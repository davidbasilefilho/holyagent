import {
  appendFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, join } from "node:path"

import { firstNonEmpty } from "@holyagent/core/config/environment.ts"
import { holyagentHome, userConfigFile } from "@holyagent/core/config/user-file.ts"
import { Data, Effect, Schema } from "effect"

import { claudeDefaultFolder, EVENTS_FOLDER, harnessOf } from "./folder.ts"
import { MAX_FILE_BYTES, sizeOf } from "./limits.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The file that keeps a machine id. Each harness's telemetry folder holds one, and the user-level
 * telemetry folder holds the one every harness agrees on (see {@link sharedMachineFile}). It is
 * never committed.
 */
export const MACHINE_FILE = "machine.json"

/**
 * The machine that run files without a machine folder are attributed to: the flat `events/<UTC
 * day>.jsonl` files an older version wrote, which a remote can carry from machines that were not
 * upgraded. Not an id, so no real machine can have it.
 */
export const LEGACY_MACHINE = "legacy"

/** The shape of a machine id: twelve lowercase hex digits, safe as a folder name and a branch. */
const MACHINE_ID = /^[0-9a-f]{12}$/

/** True when a word is a machine id, as made by {@link ensureMachineId}. */
export const isMachineId = (value: string): boolean => MACHINE_ID.test(value)

/** The id file could not be made. */
export class MachineFailed extends Data.TaggedError("MachineFailed")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Telemetry machine id failed: ${this.detail}`
  }
}

const MachineFile = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(MACHINE_ID)),
  createdAt: Schema.String,
})

const decodeFile = Schema.decodeUnknownOption(Schema.fromJsonString(MachineFile), {
  onExcessProperty: "error",
})

/**
 * The file that holds the id every harness on this machine records under: `telemetry/machine.json`
 * in the `.holyagent` folder of the user's home (`HOLYAGENT_HOME`, else the home directory), beside
 * the user config. Undefined when the environment names no home, so a caller without one (a test, a
 * bare process) keeps the id of the telemetry folder alone, as before.
 */
export const sharedMachineFile = (env: Env): string | undefined =>
  (holyagentHome(env) ?? firstNonEmpty(env["HOME"], env["USERPROFILE"])) === undefined
    ? undefined
    : join(dirname(userConfigFile(env)), "telemetry", MACHINE_FILE)

const readIdFile = (file: string): Effect.Effect<string | undefined> =>
  Effect.try(() => readFileSync(file, "utf8")).pipe(
    Effect.map((text) => {
      const decoded = decodeFile(text)
      return decoded._tag === "Some" ? decoded.value.id : undefined
    }),
    Effect.orElseSucceed((): string | undefined => undefined),
  )

/**
 * This machine's id, or undefined when there is none yet or its files are damaged: the shared id
 * when `shared` (see {@link sharedMachineFile}) holds one, else the telemetry folder's own. Never
 * writes.
 */
export const readMachineId = (folder: string, shared?: string): Effect.Effect<string | undefined> =>
  (shared === undefined ? Effect.succeed(undefined) : readIdFile(shared)).pipe(
    Effect.flatMap((common) =>
      common === undefined ? readIdFile(join(folder, MACHINE_FILE)) : Effect.succeed(common),
    ),
  )

const newId = () => crypto.randomUUID().replaceAll("-", "").slice(0, 12)

// The file is written whole under a temporary name and then linked into place in one step, so a
// process that starts at the same moment reads either no file or a complete one, never half of one.
// Linking fails when a file is there already, and that file stands: two processes that found none
// at the same moment end with the id of whichever linked first, so the caller's earlier look at the
// file never turns into an overwrite. Only a file that is there and cannot be read as an id is
// replaced, and a folder's own copy when `replace` asks for it (the folder puts it right to the id
// every harness agrees on). A folder on a file system without hard links gets the file by exclusive
// creation instead, which also leaves the first one standing. Gives the id the file holds
// afterwards: the one asked for, or the one a racing process put there first.
const place = (file: string, id: string, replace = false): Effect.Effect<string, MachineFailed> => {
  const temporary = `${file}.${process.pid}.${newId()}`
  const body = JSON.stringify({ id, createdAt: new Date().toISOString() })
  const put = Effect.try({
    try: () => linkSync(temporary, file),
    catch: (cause) => cause as NodeJS.ErrnoException,
  }).pipe(
    Effect.catch((error) =>
      error.code === "EEXIST"
        ? Effect.fail(new MachineFailed({ detail: String(error) }))
        : Effect.try({
            try: () => writeFileSync(file, body, { flag: "wx" }),
            catch: (cause) => new MachineFailed({ detail: String(cause) }),
          }),
    ),
  )
  const overwrite = Effect.try({
    try: () => renameSync(temporary, file),
    catch: (cause) => new MachineFailed({ detail: String(cause) }),
  })
  return Effect.try({
    try: () => {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(temporary, body)
    },
    catch: (cause) => new MachineFailed({ detail: String(cause) }),
  }).pipe(
    Effect.andThen(replace ? overwrite : put),
    Effect.map(() => id),
    Effect.catch((failure) =>
      readIdFile(file).pipe(
        Effect.flatMap((known) =>
          known !== undefined
            ? Effect.succeed(known)
            : existsSync(file)
              ? Effect.as(overwrite, id)
              : Effect.fail(failure),
        ),
      ),
    ),
    Effect.ensuring(Effect.try(() => rmSync(temporary, { force: true })).pipe(Effect.ignore)),
  )
}

/** The name of a file that holds a machine's runs of one UTC day. */
export const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.jsonl$/

/** The ending of a day file that a {@link moveDay} has taken: when it did, and a name of its own. */
const CLAIM = /\.moving-(\d+)-[0-9a-f]+$/

/** How old a taken file must be to count as left by a process that ended. A move takes milliseconds. */
const STALE_CLAIM_MS = 60 * 1000

/** How long a run that has opened today's file gets to write its line before the file is read. */
const SETTLE_MS = 20

/** The day files in a folder by name, those that a move has taken and not joined yet included. */
export const daysIn = (source: string): ReadonlyArray<string> => [
  ...new Set(
    readdirSync(source, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map(({ name }) => name.replace(CLAIM, ""))
      .filter((name) => DAY_FILE.test(name)),
  ),
]

/** The files that moves have taken in a folder, with when they did. */
const claimsIn = (source: string) =>
  readdirSync(source).flatMap((name) => {
    const at = CLAIM.exec(name)?.[1]
    return at === undefined ? [] : [{ name, at: Number(at) }]
  })

/** Adds the lines of `from` that `target` lacks to it. */
const joinDay = (from: string, target: string) => {
  const text = existsSync(target) ? readFileSync(target, "utf8") : ""
  const known = new Set(text.split("\n"))
  const missing = readFileSync(from, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "" && !known.has(line))
  mkdirSync(dirname(target), { recursive: true })
  if (missing.length > 0)
    appendFileSync(
      target,
      `${text === "" || text.endsWith("\n") ? "" : "\n"}${missing.join("\n")}\n`,
    )
}

/**
 * Moves a day file into another folder and joins it to the one that is there, each line once. The
 * file is first renamed beside itself, to a name no other process uses, so of several that move it
 * at once only one gets it, and a run recorded meanwhile makes a file of its own, which the next
 * move takes. A file that a process took and never joined is taken over after
 * {@link STALE_CLAIM_MS}, and only lines the target lacks are added, so a move that was cut short
 * anywhere loses and doubles nothing. A file whose join would pass {@link MAX_FILE_BYTES} stays,
 * and is read, where it is.
 */
export const moveDay = (source: string, target: string): Effect.Effect<void, unknown> => {
  const move = (from: string) =>
    Effect.gen(function* () {
      if (!existsSync(from)) return
      const fits = sizeOf(from) + sizeOf(target) <= MAX_FILE_BYTES
      if (from === source && !fits) return
      const claim = `${source}.moving-${Date.now()}-${newId()}`
      const taken = yield* Effect.try(() => renameSync(from, claim)).pipe(
        Effect.as(true),
        // Gone: another process took it first.
        Effect.catch((error) => (existsSync(from) ? Effect.fail(error) : Effect.succeed(false))),
      )
      if (!taken) return
      // A run writes to the day it is, and may have opened the file just before it was renamed.
      if (basename(source).startsWith(new Date().toISOString().slice(0, 10)))
        yield* Effect.sleep(SETTLE_MS)
      if (fits)
        yield* Effect.try(() => {
          joinDay(claim, target)
          rmSync(claim)
        }).pipe(Effect.tapError(() => putBack(claim)))
      else yield* putBack(claim)
    })
  // A link, unlike a rename, never replaces a file that a run has begun there since: the lines then
  // join that one. A file that does not fit there either waits for the next move.
  const putBack = (claim: string) =>
    Effect.try(() => linkSync(claim, source)).pipe(
      Effect.as(true),
      Effect.catch(() =>
        Effect.try(() => {
          const fits = sizeOf(claim) + sizeOf(source) <= MAX_FILE_BYTES
          if (fits) joinDay(claim, source)
          return fits
        }),
      ),
      Effect.andThen((back) => (back ? Effect.try(() => rmSync(claim)) : Effect.void)),
      Effect.ignore,
    )
  return Effect.gen(function* () {
    const folder = dirname(source)
    const left = (yield* Effect.try(() => claimsIn(folder))).filter(
      ({ name, at }) =>
        name.replace(CLAIM, "") === basename(source) && Date.now() - at > STALE_CLAIM_MS,
    )
    for (const { name } of left) yield* move(join(folder, name))
    yield* move(source)
  })
}

/**
 * Moves the run files a machine id wrote in this telemetry folder, in `<from>/` and, by an older
 * version, in `events/<from>/`, into the folder of the id that replaces it, `<to>/`, so no record
 * is left under an id the machine no longer uses (see {@link moveDay}). The old `meta.json` goes:
 * the sync writes the new one. Fails when a file cannot be moved, so the caller tries again next
 * run.
 */
const moveRuns = (folder: string, from: string, to: string): Effect.Effect<void, unknown> =>
  Effect.forEach(
    [join(folder, from), join(folder, EVENTS_FOLDER, from)],
    (source) =>
      Effect.gen(function* () {
        if (!existsSync(source)) return
        for (const name of yield* Effect.try(() => daysIn(source)))
          yield* moveDay(join(source, name), join(folder, to, name))
        // Another process is moving one, or ended in the middle: a later run looks again.
        if ((yield* Effect.try(() => claimsIn(source))).length > 0)
          return yield* new MachineFailed({ detail: `${source} is still being moved` })
        yield* Effect.try(() => rmSync(join(source, MACHINE_META_FILE), { force: true }))
      }).pipe(
        // Removed only when empty: a file left behind keeps its folder.
        Effect.andThen(Effect.try(() => rmdirSync(source)).pipe(Effect.ignore)),
      ),
    { discard: true },
  )

/**
 * This machine's id: a stable random one, made the first time. It is twelve hex digits from a
 * random UUID, so it names no person, host or path. Every harness of one machine records under the
 * same id, which `shared` (see {@link sharedMachineFile}) holds; each telemetry folder keeps a copy
 * in its own {@link MACHINE_FILE}, as older versions did.
 *
 * - The shared id stands once there is one. A folder whose copy is missing, damaged or another id
 *   takes it, and the run files it wrote under that other id move into the shared id's folder, so
 *   no record is lost (see {@link moveRuns}).
 * - Without a shared file, the first harness to run makes it, from `preferred` when that finds an id
 *   (Pi and Codex pass Claude Code's, see {@link claudeMachineId}, so the harness that has the
 *   longest history and a `machines/<id>` branch keeps its id), else from its own id, so a machine
 *   that has only used one harness keeps its id, or from a new one when there is none.
 * - Without `shared`, or when it cannot be written, the telemetry folder's own id is used alone: a
 *   file that cannot be read as an id is replaced by a new one.
 *
 * Fails with {@link MachineFailed} when the folder cannot be written.
 */
export const ensureMachineId = (
  folder: string,
  shared?: string,
  preferred?: Effect.Effect<string | undefined>,
): Effect.Effect<string, MachineFailed> =>
  Effect.gen(function* () {
    const local = join(folder, MACHINE_FILE)
    const own = yield* readIdFile(local)
    const alone = () => (own === undefined ? place(local, newId()) : Effect.succeed(own))
    if (shared === undefined) return yield* alone()
    const common = yield* readIdFile(shared)
    if (own !== undefined && own === common) return own
    // The preferred id is looked for only when the shared file has to be made.
    const seed = common === undefined && preferred !== undefined ? yield* preferred : undefined
    const stands =
      common ??
      (yield* place(shared, seed ?? own ?? newId()).pipe(
        Effect.orElseSucceed((): string | undefined => undefined),
      ))
    if (stands === undefined) return yield* alone()
    if (stands !== own) {
      // The copy is put right once the records under the old id are safe in the new one.
      const moved = own === undefined ? Effect.void : moveRuns(folder, own, stands)
      yield* moved.pipe(Effect.andThen(place(local, stands, true)), Effect.ignore)
    }
    return stands
  })

/**
 * The id Claude Code's telemetry folder holds, for Pi and Codex to make the shared id from when
 * they run before Claude Code does: Claude Code's folder is the one that may have a long history on
 * the remote and a `machines/<id>` branch, which a different id would break. Only another harness
 * looks: it reads the folder Claude Code would use (`CLAUDE_PLUGIN_DATA`, else its default) and the
 * plugin data folders of Claude Code's config folder that are named for HolyAgent, as the host
 * names them `<plugin>-<marketplace>`; of the ids found, the one in a folder that holds a
 * repository or run files wins, and when several do, the first in that order (the folder Claude
 * Code would use, then the named ones). Undefined for Claude Code itself, and when none is found,
 * then the caller's own id is used and a branch collision is settled by the sync (see
 * `proposeBranch`).
 */
export const claudeMachineId = (env: Env): Effect.Effect<string | undefined> =>
  harnessOf(env) === "claude"
    ? Effect.succeed(undefined)
    : Effect.gen(function* () {
        const plugins = join(
          firstNonEmpty(env["CLAUDE_CONFIG_DIR"]) ??
            join(firstNonEmpty(env["HOME"]) ?? homedir(), ".claude"),
          "plugins",
          "data",
        )
        const named = Effect.try(() => readdirSync(plugins)).pipe(
          Effect.orElseSucceed((): string[] => []),
          Effect.map((names) =>
            names
              .filter((name) => name === "holyagent" || name.startsWith("holyagent-"))
              .toSorted()
              .map((name) => join(plugins, name, "telemetry")),
          ),
        )
        const folders = [claudeDefaultFolder(env), ...(yield* named)]
        const found: Array<{ readonly id: string; readonly used: boolean }> = []
        for (const candidate of folders) {
          const id = yield* readIdFile(join(candidate, MACHINE_FILE))
          if (id !== undefined)
            found.push({
              id,
              used:
                existsSync(join(candidate, ".git")) ||
                existsSync(join(candidate, id)) ||
                existsSync(join(candidate, EVENTS_FOLDER)),
            })
        }
        // The default folder of a checkout and an installed plugin's folder can hold different ids:
        // the one that has a repository or run files is the harness's history.
        return (found.find(({ used }) => used) ?? found[0])?.id
      })

/**
 * The file in a machine's folder that names the machine (`{"id", "name"}`); the sync writes it so
 * the name travels with the records.
 */
export const MACHINE_META_FILE = "meta.json"
