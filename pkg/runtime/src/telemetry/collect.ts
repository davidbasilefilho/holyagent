import { existsSync, readdirSync } from "node:fs"
import { dirname, join } from "node:path"

import { homeDirectory } from "@holyagent/core/config/environment.ts"
import type { Integration } from "@holyagent/core/config/integrations.ts"
import { mainScript } from "@holyagent/core/platform/index.ts"
import { agyT3Profiles } from "@holyagent/core/setup/agy-folders.ts"
import { nativeUserHome } from "@holyagent/core/setup/environment.ts"
import { spawn } from "@holyagent/core/state/process.ts"
import { Data, Effect, Schema } from "effect"

import { BUNDLED_VERSION } from "../cli/version.ts"
import { AOT_VARIABLE, readyProgram } from "../native/aot.ts"
import { sessionFolders } from "../usage/load.ts"
import { inCloud } from "./cloud.ts"
import { HARNESSES, type Harness, telemetryFolder } from "./folder.ts"
import { isMachineId, readMachineId, sharedMachineFile } from "./machine.ts"
import { markerSet } from "./marker.ts"
import { optedOut } from "./record.ts"
import { telemetryAutosync, telemetryEnabled } from "./setting.ts"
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

/** The line that stands for a collection before there is a place for its records. */
const NOT_READY =
  "no session was read: the telemetry repository is not set up yet (the first `holyagent-cli telemetry sync` makes it)"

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
 * The program after the plugin's own `aot-fetch.js` has downloaded and checked it, as the start of
 * a session does. After an update no session may have started yet, and the scheduled job would read
 * nothing until one does. Undefined where that script is not beside this one, or without a
 * network.
 */
const fetchedProgram = (data: string, env: Env) =>
  Effect.gen(function* () {
    const script = join(dirname(mainScript()), "aot-fetch.js")
    if (!existsSync(script) || env[AOT_VARIABLE]?.trim().toLowerCase() === "off") return undefined
    yield* spawn(process.execPath, [script, join(data, "aot")], {
      cwd: "/",
      env: { HOME: homeDirectory(env) },
      maxOutputBytes: 65_536,
    }).pipe(Effect.catchDefect(() => Effect.void))
    return readyProgram(data, env)
  })

/**
 * The program in Blood of this build, or why it cannot be used: undefined when there is none. The
 * scheduled job runs only files that nobody but the account can write, so this one is checked too.
 */
const program = (env: Env): Effect.Effect<string | undefined, CollectFailed> =>
  Effect.gen(function* () {
    const data = dirname(telemetryFolder("claude", env, mainScript()))
    const found = readyProgram(data, env) ?? (yield* fetchedProgram(data, env))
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

/** Transcripts to read: those of a host, in a folder. */
interface Source {
  readonly host: Integration
  readonly folder: string
}

/** Where the records go, and what they say of the machine. */
interface Target {
  readonly folder: string
  /** The folder for what the program has to remember. */
  readonly memory: string
  readonly machine: string
  readonly environment: "local" | "cloud" | "benchmark"
}

/**
 * Reads one source after the other, in `seconds` for all of them, and says in one line what came of
 * it.
 */
const collect = (
  env: Env,
  sources: ReadonlyArray<Source>,
  to: Target,
  seconds: number,
): Effect.Effect<string, CollectFailed> =>
  Effect.gen(function* () {
    const path = yield* program(env)
    if (path === undefined) return NO_PROGRAM
    const end = Date.now() + seconds * 1000
    let [written, unreadable, left] = [0, 0, 0]
    for (const { host, folder } of sources) {
      const rest = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      const it = yield* Schema.decodeUnknownEffect(Collected, { onExcessProperty: "error" })(
        yield* answer(path, [
          "collect",
          host,
          folder,
          to.folder,
          to.memory,
          to.machine,
          to.environment,
          BUNDLED_VERSION,
          String(rest),
        ]),
      ).pipe(Effect.mapError(() => new CollectFailed({ detail: "it gave no answer" })))
      if (it.is_busy) return "another run is reading the sessions"
      written += it.written
      unreadable += it.unreadable
      left += it.left
    }
    return [
      `${count(written, "session")} new or changed`,
      ...(unreadable === 0 ? [] : [`${count(unreadable, "file")} could not be read`]),
      ...(left === 0 ? [] : [`${count(left, "session")} left for the next time`]),
    ].join(", ")
  })

/** Whether the person has telemetry on for a host. */
const isOn = (host: Harness, env: Env, script: string) =>
  telemetryEnabled(env, host).pipe(
    Effect.map((enabled) => enabled && !markerSet(telemetryFolder(host, env, script))),
  )

/** The folders with the conversations of Antigravity: its own, and one for each account of T3 Code. */
const agyFolders = (env: Env) =>
  agyT3Profiles(env).pipe(
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
    Effect.map((profiles) =>
      [
        join(nativeUserHome(env), ".gemini", "antigravity-cli"),
        ...profiles.map((profile) => join(profile, "antigravity-acp")),
      ].map((folder) => join(folder, "brain")),
    ),
  )

/**
 * The transcripts of every host whose telemetry is on. Those of Claude Code are in
 * `<claude>/projects` for its telemetry in `<claude>/plugins/data/<plugin>/telemetry`, as the
 * scheduled job knows no other name for `<claude>`.
 */
const sources = (env: Env, script: string): Effect.Effect<ReadonlyArray<Source>> =>
  Effect.gen(function* () {
    const claude = /^(.+)[\\/]plugins[\\/]data[\\/][^\\/]+[\\/]telemetry$/.exec(
      telemetryFolder("claude", env, script),
    )?.[1]
    const folders = {
      ...sessionFolders(env),
      ...(claude === undefined ? {} : { claude: join(claude, "projects") }),
    }
    const on = yield* Effect.filter(HARNESSES, (host) => isOn(host, env, script))
    const found: Source[] = on.map((host) => ({ host, folder: folders[host] }))
    if (yield* telemetryEnabled(env, "agy"))
      for (const folder of yield* agyFolders(env)) found.push({ host: "agy", folder })
    return found.filter(({ folder }) => existsSync(folder))
  })

/**
 * The host whose repository gets the records of all sessions of this machine: the first one that
 * syncs in the background, else the first one that has a repository. The repositories of a machine
 * share their remote and its id, so one of them is enough, and a second would count each session
 * twice until it is synced. Undefined when no host with telemetry on has one.
 */
export const collectingHost = (env: Env, script = mainScript()) =>
  Effect.gen(function* () {
    if (optedOut(env)) return undefined
    const ready = yield* Effect.filter(HARNESSES, (host) =>
      existsSync(join(telemetryFolder(host, env, script), ".git", "HEAD"))
        ? isOn(host, env, script)
        : Effect.succeed(false),
    )
    const synced = yield* Effect.filter(ready, (host) => telemetryAutosync(env, host))
    return synced[0] ?? ready[0]
  })

/**
 * Writes the record, the page and the sums of every session of this machine that changed since the
 * last time into the repository of {@link collectingHost}, whichever host it is of, and says in one
 * line what it did. Nothing is read of a host whose telemetry is off, or before there is a
 * repository.
 */
export const collectSessions = (
  env: Env,
  seconds = ASKED_SECONDS,
  script = mainScript(),
): Effect.Effect<string, CollectFailed> =>
  Effect.gen(function* () {
    const host = yield* collectingHost(env, script)
    if (host === undefined) {
      const some = yield* Effect.filter(HARNESSES, (each) => isOn(each, env, script))
      return optedOut(env) || some.length === 0
        ? "no session was read: telemetry is off"
        : NOT_READY
    }
    const folder = telemetryFolder(host, env, script)
    const machine = yield* readMachineId(folder, sharedMachineFile(env))
    if (machine === undefined || !isMachineId(machine)) return NOT_READY
    const memory = join(folder, ".git", "holyagent-collect")
    const environment = inCloud(env) ? "cloud" : "local"
    return yield* collect(
      env,
      yield* sources(env, script),
      { folder, memory, machine, environment },
      seconds,
    )
  })

/** Like {@link collectSessions} for the transcripts of a host in one folder, into any other one. */
export const collectBetween = (host: Integration, from: string, to: string, env: Env) =>
  collect(
    env,
    [{ host, folder: from }],
    { folder: to, memory: join(to, ".collect"), machine: NO_MACHINE, environment: "benchmark" },
    ASKED_SECONDS,
  )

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
