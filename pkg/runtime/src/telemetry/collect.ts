import { existsSync, readdirSync } from "node:fs"
import { dirname, join } from "node:path"

import { homeDirectory } from "@holyagent/core/config/environment.ts"
import { mainScript } from "@holyagent/core/platform/index.ts"
import { claudeConfigDirectory } from "@holyagent/core/setup/environment.ts"
import { spawn } from "@holyagent/core/state/process.ts"
import { Data, Effect, Schema } from "effect"

import { BUNDLED_VERSION } from "../cli/version.ts"
import { readyProgram } from "../native/aot.ts"
import { inCloud } from "./cloud.ts"
import { telemetryFolder } from "./folder.ts"
import { isMachineId, readMachineId, sharedMachineFile } from "./machine.ts"
import { markerSet } from "./marker.ts"
import { optedOut } from "./record.ts"
import { telemetryEnabled } from "./setting.ts"
import { programFlaw, privateGroup } from "./trust.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The records or pages of the sessions could not be written. */
export class CollectFailed extends Data.TaggedError("CollectFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return `The sessions could not be written to the telemetry: ${this.detail}`
  }
}

/** The line that stands for a collection on a machine without the program that does it. */
export const NO_PROGRAM =
  "no session was read: that takes HolyAgent's own program for this system, which the Claude Code plugin downloads at the start of a session"

/** The most a scheduled collection takes before the sync goes on, which has to end in time too. */
export const SCHEDULED_SECONDS = 300

/** The time of a collection that a person started, long enough for a first one: ten hours. */
const ASKED_SECONDS = 36_000

/** The machine of records that are of no real one. */
const NO_MACHINE = "000000000000"

const Collected = Schema.fromJsonString(
  Schema.Struct({
    written: Schema.Number,
    unreadable: Schema.Number,
    left: Schema.Number,
    is_busy: Schema.Boolean,
  }),
)

/**
 * The program in Blood of this build, or why it cannot be used: undefined when there is none. The
 * scheduled job runs only files that nobody but the account can write, so this one is checked too.
 */
const program = (env: Env): Effect.Effect<string | undefined, CollectFailed> =>
  Effect.gen(function* () {
    const found = readyProgram(dirname(telemetryFolder("claude", env, mainScript())), env)
    if (found === undefined) return undefined
    const flaw = programFlaw(found, homeDirectory(env), yield* privateGroup)
    if (flaw === undefined) return found
    return yield* new CollectFailed({ detail: `HolyAgent's program is ${flaw}` })
  })

/** Runs the program, which needs no variable and no working directory, and gives what it prints. */
const answer = (path: string, args: ReadonlyArray<string>) =>
  spawn(path, args, { cwd: "/", env: {}, maxOutputBytes: 65_536 }).pipe(
    Effect.catchDefect(() => Effect.fail(new CollectFailed({ detail: "it did not start" }))),
    Effect.flatMap(({ code, stdout, stderr }) =>
      code === 0
        ? Effect.succeed(new TextDecoder().decode(stdout))
        : Effect.fail(new CollectFailed({ detail: stderr.trim() || `it ended with ${code}` })),
    ),
  )

const count = (many: number, of: string) => `${many} ${of}${many === 1 ? "" : "s"}`

/** Collects with these arguments of the program, and says in one line what came of it. */
const collect = (env: Env, args: ReadonlyArray<string>): Effect.Effect<string, CollectFailed> =>
  Effect.gen(function* () {
    const path = yield* program(env)
    if (path === undefined) return NO_PROGRAM
    const it = yield* Schema.decodeUnknownEffect(Collected, { onExcessProperty: "error" })(
      yield* answer(path, ["collect", "claude", ...args]),
    ).pipe(Effect.mapError(() => new CollectFailed({ detail: "it gave no answer" })))
    if (it.is_busy) return "another run is reading the sessions"
    return [
      `${count(it.written, "session")} new or changed`,
      ...(it.unreadable === 0 ? [] : [`${count(it.unreadable, "file")} could not be read`]),
      ...(it.left === 0 ? [] : [`${count(it.left, "session")} left for the next time`]),
    ].join(", ")
  })

/**
 * The folder with the transcripts of the Claude Code whose telemetry is in `folder`:
 * `<claude>/projects` for `<claude>/plugins/data/<plugin>/telemetry`, as the scheduled job knows no
 * other name for `<claude>`.
 */
const transcripts = (folder: string, env: Env) => {
  const claude = /^(.+)[\\/]plugins[\\/]data[\\/][^\\/]+[\\/]telemetry$/.exec(folder)?.[1]
  return join(claude ?? claudeConfigDirectory(env), "projects")
}

/**
 * Writes the record, the page and the sums of every Claude Code session of this machine that
 * changed since the last time into the repository at `folder`, and says in one line what it did.
 * Nothing is read while telemetry is off or before the repository is there.
 */
export const collectSessions = (
  folder: string,
  env: Env,
  seconds = ASKED_SECONDS,
): Effect.Effect<string, CollectFailed> =>
  Effect.gen(function* () {
    if (optedOut(env) || markerSet(folder) || !(yield* telemetryEnabled(env, "claude")))
      return "no session was read: telemetry is off"
    const machine = yield* readMachineId(folder, sharedMachineFile(env))
    if (machine === undefined || !isMachineId(machine) || !existsSync(join(folder, ".git", "HEAD")))
      return "no session was read: the telemetry repository is not set up yet (the first `holyagent-cli telemetry sync` makes it)"
    return yield* collect(env, [
      transcripts(folder, env),
      folder,
      join(folder, ".git", "holyagent-collect"),
      machine,
      inCloud(env) ? "cloud" : "local",
      BUNDLED_VERSION,
      String(seconds),
    ])
  })

/** Like {@link collectSessions} for the transcripts in one folder, into any other one. */
export const collectBetween = (from: string, to: string, env: Env) =>
  collect(env, [
    from,
    to,
    join(to, ".collect"),
    NO_MACHINE,
    "benchmark",
    BUNDLED_VERSION,
    String(ASKED_SECONDS),
  ])

/** Whether any machine has records of sessions in the repository. */
const hasSessions = (folder: string) =>
  readdirSync(folder).some(
    (name) => isMachineId(name) && existsSync(join(folder, name, "sessions")),
  )

/**
 * Makes the pages and sums of a repository again from the records in it. Without the program they
 * stay as they are, which only matters where there are sessions.
 */
export const writePages = (
  folder: string,
  env: Env,
  machine: string,
): Effect.Effect<void, CollectFailed> =>
  Effect.gen(function* () {
    if (!hasSessions(folder)) return
    const path = yield* program(env)
    if (path === undefined)
      return yield* new CollectFailed({
        detail:
          "HolyAgent's own program for this system is not ready, so the pages stay as they are",
      })
    yield* answer(path, ["pages", folder, machine])
  })
