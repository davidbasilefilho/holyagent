import { readFileSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"

import { Data, Effect, Option, Schema } from "effect"

import { writeFileAtomic } from "../../../core/src/setup/atomic-file.ts"
import { sharedMachineFile } from "./machine.ts"
import { savedRemoteProblem } from "./remote.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The file beside `machine.json` that holds the remote the person chose for this machine. */
export const SHARED_REMOTE_FILE = "remote.json"

/** The shared remote could not be saved or removed. */
export class SharedRemoteFailed extends Data.TaggedError("SharedRemoteFailed")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Telemetry remote could not be saved: ${this.detail}`
  }
}

const SharedRemote = Schema.Struct({ url: Schema.String })

const decodeFile = Schema.decodeUnknownOption(Schema.fromJsonString(SharedRemote), {
  onExcessProperty: "error",
})

/**
 * The file that holds the remote every harness's telemetry repository on this machine adopts when
 * it has none: `telemetry/remote.json` in the `.holyagent` folder of the user's home, beside the
 * shared machine id (see {@link sharedMachineFile}). The plugin's data folder is named for the
 * marketplace the plugin was installed from and does not exist yet when a cloud environment's setup
 * script runs, so the choice is kept here, where every run finds it. Undefined when the environment
 * names no home.
 */
export const sharedRemoteFile = (env: Env): string | undefined => {
  const machine = sharedMachineFile(env)
  return machine === undefined ? undefined : join(dirname(machine), SHARED_REMOTE_FILE)
}

/**
 * The remote the person chose at setup, or undefined when there is none, the file cannot be read or
 * its URL fails the rule of `telemetry remote` (see `savedRemoteProblem`): a file written by other
 * means is held to the same rule as every sync. Never writes.
 */
export const readSharedRemote = (env: Env): Effect.Effect<string | undefined> => {
  const file = sharedRemoteFile(env)
  if (file === undefined) return Effect.succeed(undefined)
  return Effect.try(() => readFileSync(file, "utf8")).pipe(
    Effect.map((text) => {
      const decoded = decodeFile(text)
      return Option.isSome(decoded) && savedRemoteProblem(decoded.value.url) === undefined
        ? decoded.value.url
        : undefined
    }),
    Effect.orElseSucceed((): string | undefined => undefined),
  )
}

/**
 * Saves the remote for every harness of this machine: the file is written whole (see
 * {@link writeFileAtomic}), so a run that reads it meanwhile sees the old file or the new one. A
 * no-op when the environment names no home.
 */
export const writeSharedRemote = (
  env: Env,
  url: string,
): Effect.Effect<void, SharedRemoteFailed> => {
  const file = sharedRemoteFile(env)
  if (file === undefined) return Effect.void
  return writeFileAtomic(file, JSON.stringify({ url })).pipe(
    Effect.mapError((error) => new SharedRemoteFailed({ detail: error.detail })),
  )
}

/** Forgets the saved remote, as `--telemetry-remote none` does; nothing happens when there is none. */
export const clearSharedRemote = (env: Env): Effect.Effect<void, SharedRemoteFailed> => {
  const file = sharedRemoteFile(env)
  if (file === undefined) return Effect.void
  return Effect.try({
    try: () => rmSync(file, { force: true }),
    catch: (cause) => new SharedRemoteFailed({ detail: String(cause) }),
  })
}

/**
 * Whether the repository in `folder` has an `origin` remote. Reads the repository's own config file
 * and runs no process, so the recorder can ask on every run; a folder that is no repository, or a
 * config that cannot be read, has none.
 */
export const hasOrigin = (folder: string): Effect.Effect<boolean> =>
  Effect.try(() => readFileSync(join(folder, ".git", "config"), "utf8")).pipe(
    Effect.map((config) => /^\[remote "origin"\]/m.test(config)),
    Effect.orElseSucceed(() => false),
  )

/**
 * Whether a sync of the repository in `folder` has somewhere to send to: it has an `origin`, or a
 * remote is saved for it to adopt. Two small file reads and no process.
 */
export const hasRemote = (folder: string, env: Env): Effect.Effect<boolean> =>
  hasOrigin(folder).pipe(
    Effect.flatMap((has) =>
      has
        ? Effect.succeed(true)
        : readSharedRemote(env).pipe(Effect.map((url) => url !== undefined)),
    ),
  )

/**
 * The saved remote when the repository in `folder` has no `origin` of its own and so should adopt
 * it, else undefined: no remote saved, or the repository keeps the one it has. Two small file reads
 * and no process.
 */
export const adoptableRemote = (folder: string, env: Env): Effect.Effect<string | undefined> =>
  readSharedRemote(env).pipe(
    Effect.flatMap((url) =>
      url === undefined
        ? Effect.succeed(undefined)
        : hasOrigin(folder).pipe(Effect.map((has) => (has ? undefined : url))),
    ),
  )
