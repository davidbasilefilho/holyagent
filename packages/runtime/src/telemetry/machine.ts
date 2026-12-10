import {
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

import { Data, Effect, Schema } from "effect"

/** The file inside the telemetry folder that keeps this machine's id. It is never committed. */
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
 * This machine's id, or undefined when the telemetry folder has none yet or its file is damaged.
 * Never writes.
 */
export const readMachineId = (folder: string): Effect.Effect<string | undefined> =>
  Effect.try(() => readFileSync(join(folder, MACHINE_FILE), "utf8")).pipe(
    Effect.map((text) => {
      const decoded = decodeFile(text)
      return decoded._tag === "Some" ? decoded.value.id : undefined
    }),
    Effect.orElseSucceed((): string | undefined => undefined),
  )

// The file is written whole under a temporary name and then put in place in one step, so a process
// that starts at the same moment reads either no file or a complete one, never half of one. A new
// file is linked (it fails when one appeared meanwhile, and that one stands); a damaged one is
// replaced. A folder on a file system without hard links gets the file by exclusive creation
// instead, which also leaves the first one standing when two processes race.
const create = (folder: string, replace: boolean): Effect.Effect<string, MachineFailed> => {
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12)
  const file = join(folder, MACHINE_FILE)
  const temporary = join(folder, `${MACHINE_FILE}.${process.pid}.${id}`)
  const body = JSON.stringify({ id, createdAt: new Date().toISOString() })
  const place = replace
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
      mkdirSync(folder, { recursive: true })
      writeFileSync(temporary, body)
    },
    catch: (cause) => new MachineFailed({ detail: String(cause) }),
  }).pipe(
    Effect.andThen(place),
    Effect.map(() => id),
    Effect.ensuring(Effect.try(() => rmSync(temporary, { force: true })).pipe(Effect.ignore)),
    Effect.catch((failure) =>
      readMachineId(folder).pipe(
        Effect.flatMap((known) =>
          known === undefined ? Effect.fail(failure) : Effect.succeed(known),
        ),
      ),
    ),
  )
}

/**
 * This machine's id: a stable random one, made the first time and kept in {@link MACHINE_FILE} in
 * the telemetry folder. It is twelve hex digits from a random UUID, so it names no person, host or
 * path. A file that cannot be read as an id is replaced by a new id. Fails with
 * {@link MachineFailed} when the folder cannot be written.
 */
export const ensureMachineId = (folder: string): Effect.Effect<string, MachineFailed> =>
  readMachineId(folder).pipe(
    Effect.flatMap((known) =>
      // A file that is there but is no id is replaced; otherwise the first id is made.
      known === undefined
        ? create(folder, existsSync(join(folder, MACHINE_FILE)))
        : Effect.succeed(known),
    ),
  )

/**
 * The file in a machine's folder below `events` that names the machine (`{"id", "name"}`); the sync
 * writes it so the name travels with the records.
 */
export const MACHINE_META_FILE = "meta.json"
