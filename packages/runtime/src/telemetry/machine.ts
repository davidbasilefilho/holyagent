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
import { dirname, join } from "node:path"

import { firstNonEmpty } from "@holyagent/core/config/environment.ts"
import { userConfigFile } from "@holyagent/core/config/user-file.ts"
import { Data, Effect, Schema } from "effect"

import { EVENTS_FOLDER } from "./folder.ts"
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
 * in the user-level HolyAgent folder, beside the user config (`HOLYAGENT_HOME`, else
 * `~/.holyagent`). Undefined when the environment names no home, so a caller without one (a test, a
 * bare process) keeps the id of the telemetry folder alone, as before.
 */
export const sharedMachineFile = (env: Env): string | undefined =>
  firstNonEmpty(env["HOLYAGENT_HOME"], env["HOME"], env["USERPROFILE"]) === undefined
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

// The file is written whole under a temporary name and then put in place in one step, so a process
// that starts at the same moment reads either no file or a complete one, never half of one. A new
// file is linked (it fails when one appeared meanwhile, and that one stands); a damaged one is
// replaced. A folder on a file system without hard links gets the file by exclusive creation
// instead, which also leaves the first one standing when two processes race. Gives the id the file
// holds afterwards: the one asked for, or the one a racing process put there first.
const place = (
  file: string,
  id: string,
  replace: boolean,
): Effect.Effect<string, MachineFailed> => {
  const temporary = `${file}.${process.pid}.${newId()}`
  const body = JSON.stringify({ id, createdAt: new Date().toISOString() })
  const put = replace
    ? Effect.try({
        try: () => renameSync(temporary, file),
        catch: (cause) => new MachineFailed({ detail: String(cause) }),
      })
    : Effect.try({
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
  return Effect.try({
    try: () => {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(temporary, body)
    },
    catch: (cause) => new MachineFailed({ detail: String(cause) }),
  }).pipe(
    Effect.andThen(put),
    Effect.map(() => id),
    Effect.ensuring(Effect.try(() => rmSync(temporary, { force: true })).pipe(Effect.ignore)),
    Effect.catch((failure) =>
      readIdFile(file).pipe(
        Effect.flatMap((known) =>
          known === undefined ? Effect.fail(failure) : Effect.succeed(known),
        ),
      ),
    ),
  )
}

/**
 * Moves the run files a machine id wrote in this telemetry folder, `events/<from>/`, into the
 * folder of the id that replaces it, `events/<to>/`, so no record is left under an id the machine
 * no longer uses. A day both ids have is joined by appending (the file of `to` keeps its own lines,
 * so a process appending to it meanwhile loses nothing) unless the result would pass
 * {@link MAX_FILE_BYTES}, in which case that file stays where it is. The old `meta.json` goes: the
 * sync writes the new one. Fails when a file cannot be moved, so the caller tries again next run.
 */
const moveRuns = (folder: string, from: string, to: string): Effect.Effect<void, unknown> =>
  Effect.try(() => {
    const source = join(folder, EVENTS_FOLDER, from)
    const target = join(folder, EVENTS_FOLDER, to)
    if (!existsSync(source)) return
    mkdirSync(target, { recursive: true })
    for (const entry of readdirSync(source, { withFileTypes: true })) {
      if (!entry.isFile()) continue
      const file = join(source, entry.name)
      const into = join(target, entry.name)
      if (entry.name === MACHINE_META_FILE) rmSync(file)
      else if (!entry.name.endsWith(".jsonl")) continue
      else if (!existsSync(into)) renameSync(file, into)
      else if (sizeOf(file) + sizeOf(into) <= MAX_FILE_BYTES) {
        const text = readFileSync(file, "utf8")
        appendFileSync(into, text.endsWith("\n") ? text : `${text}\n`)
        rmSync(file)
      }
    }
  }).pipe(
    // Removed only when empty: a file left behind keeps its folder.
    Effect.andThen(
      Effect.try(() => rmdirSync(join(folder, EVENTS_FOLDER, from))).pipe(Effect.ignore),
    ),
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
 * - Without a shared file, the first harness to run makes it from its own id, so a machine that has
 *   only used one harness keeps its id, or from a new one when there is none.
 * - Without `shared`, or when it cannot be written, the telemetry folder's own id is used alone: a
 *   file that cannot be read as an id is replaced by a new one.
 *
 * Fails with {@link MachineFailed} when the folder cannot be written.
 */
export const ensureMachineId = (
  folder: string,
  shared?: string,
): Effect.Effect<string, MachineFailed> =>
  Effect.gen(function* () {
    const local = join(folder, MACHINE_FILE)
    const own = yield* readIdFile(local)
    const alone = () =>
      own === undefined ? place(local, newId(), existsSync(local)) : Effect.succeed(own)
    if (shared === undefined) return yield* alone()
    const common = yield* readIdFile(shared)
    if (own !== undefined && own === common) return own
    const stands =
      common ??
      (yield* place(shared, own ?? newId(), existsSync(shared)).pipe(
        Effect.orElseSucceed((): string | undefined => undefined),
      ))
    if (stands === undefined) return yield* alone()
    if (stands !== own) {
      // The copy is put right once the records under the old id are safe in the new one.
      const moved = own === undefined ? Effect.void : moveRuns(folder, own, stands)
      yield* moved.pipe(Effect.andThen(place(local, stands, existsSync(local))), Effect.ignore)
    }
    return stands
  })

/**
 * The file in a machine's folder below `events` that names the machine (`{"id", "name"}`); the sync
 * writes it so the name travels with the records.
 */
export const MACHINE_META_FILE = "meta.json"
