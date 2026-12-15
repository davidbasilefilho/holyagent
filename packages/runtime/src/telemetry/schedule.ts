import { existsSync, readFileSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"

import { syncCron } from "@holyagent/core/config/sync-interval.ts"
import { Context, Data, Effect, Option, Schema } from "effect"

import { writeFileAtomic } from "../../../core/src/setup/atomic-file.ts"
import { errorDetail, errorMessage } from "../setup/errors.ts"
import { CLOUD_FILE, inCloud, userTelemetryFolder } from "./cloud.ts"
import {
  cronFor,
  FOREIGN_HOME,
  NOTICE_FILE,
  ownsHome,
  registrationFailure,
  SCHEDULE_FILE,
  SCHEDULE_TITLE,
} from "./job.ts"
import launcherSource from "./launcher.txt" with { type: "text" }
import { optedOut } from "./record.ts"
import { telemetryAutosyncAny, telemetrySyncInterval } from "./setting.ts"

export { Cron, type CronApi, SCHEDULE_FILE, SCHEDULE_TITLE } from "./job.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The launcher the job runs, in the user-level telemetry folder (see {@link userTelemetryFolder}). */
export const LAUNCHER_FILE = "sync.ts"

/** The scheduler or the loop could not be set up or taken away. */
export class ScheduleFailed extends Data.TaggedError("ScheduleFailed")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Telemetry schedule failed: ${this.detail}`
  }
}

/** Starts the loop a cloud container runs in place of a scheduler; {@link CloudLoop} replaces it. */
export interface LoopApi {
  /** Starts the launcher in a process of its own that repeats the sync every `minutes`. */
  readonly start: (
    launcher: string,
    minutes: number,
    cli: string | undefined,
    env: Env,
  ) => Effect.Effect<void, ScheduleFailed>
}

/** Puts the start of the cloud loop in place of the real one, for tests. */
export class CloudLoop extends Context.Service<CloudLoop, LoopApi>()("holyagent/CloudLoop") {}

const liveLoop: LoopApi = {
  start: (launcher, minutes, cli, env) =>
    Effect.try({
      try: () => {
        const config = join(dirname(launcher), "empty-bunfig.toml")
        Bun.spawn({
          cmd: [
            process.execPath,
            "--no-env-file",
            ...(existsSync(config) ? [`--config=${config}`] : []),
            launcher,
            "--every",
            String(minutes),
            ...(cli === undefined ? [] : ["--cli", cli]),
          ],
          env: { ...env },
          stdin: "ignore",
          stdout: "ignore",
          stderr: "ignore",
          detached: true,
        }).unref()
      },
      catch: (cause) => new ScheduleFailed({ detail: errorMessage(cause) }),
    }),
}

/** The folders of the harnesses that a scheduler's bare environment does not carry. */
const CAPTURED = ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "PI_CODING_AGENT_DIR", "BUN_INSTALL"] as const

const Registered = Schema.Struct({
  minutes: Schema.Number,
  cron: Schema.String,
  env: Schema.Record(Schema.String, Schema.String),
  /**
   * The CLI that registered the job, which the launcher falls back on when it finds no installed
   * one: a machine whose only HolyAgent runs through `bunx` or Codex's install has nothing to
   * find.
   */
  cli: Schema.optionalKey(Schema.String),
})

/** What setup registered: see {@link SCHEDULE_FILE}. */
type Registered = typeof Registered.Type

const decodeRegistered = Schema.decodeUnknownOption(Schema.fromJsonString(Registered), {
  onExcessProperty: "error",
})

const readRegistered = (folder: string): Effect.Effect<Registered | undefined> =>
  Effect.try(() => readFileSync(join(folder, SCHEDULE_FILE), "utf8")).pipe(
    Effect.map((text) => {
      const decoded = decodeRegistered(text)
      return Option.isSome(decoded) ? decoded.value : undefined
    }),
    Effect.orElseSucceed((): Registered | undefined => undefined),
  )

const captured = (env: Env): Record<string, string> =>
  Object.fromEntries(
    CAPTURED.flatMap((name) => {
      const value = env[name]
      return value === undefined || value.trim() === "" ? [] : [[name, value] as const]
    }),
  )

const sameRegistration = (left: Registered, right: Registered): boolean =>
  left.minutes === right.minutes &&
  left.cron === right.cron &&
  Object.keys(left.env).length === Object.keys(right.env).length &&
  Object.entries(left.env).every(([name, value]) => right.env[name] === value)

const launcherText = (folder: string) =>
  Effect.try(() => readFileSync(join(folder, LAUNCHER_FILE), "utf8")).pipe(
    Effect.orElseSucceed((): string | undefined => undefined),
  )

/** Writes the launcher when the file differs from this version's: a new version replaces it. */
const writeLauncher = (folder: string): Effect.Effect<string, ScheduleFailed> =>
  launcherText(folder).pipe(
    Effect.flatMap((text) =>
      text === launcherSource
        ? Effect.void
        : writeFileAtomic(join(folder, LAUNCHER_FILE), launcherSource).pipe(
            Effect.mapError((error) => new ScheduleFailed({ detail: error.message })),
          ),
    ),
    Effect.as(join(folder, LAUNCHER_FILE)),
  )

/** What reconciling the machine's background sync did, or would do on a dry run. */
export type ScheduleOutcome =
  /** Nothing is wanted and nothing is there. */
  | { readonly kind: "idle" }
  /** `telemetry.autosync` is on, no job is registered and this run does not register one. */
  | { readonly kind: "unscheduled" }
  /** The job is registered as the settings say. */
  | { readonly kind: "current"; readonly minutes: number }
  /** The job was registered, or registered again for a changed period (`previous`). */
  | {
      readonly kind: "registered"
      readonly minutes: number
      readonly pattern: string
      readonly previous?: number
    }
  /** The job was taken away. */
  | { readonly kind: "removed" }
  /** A cloud container runs a loop, not a job. */
  | { readonly kind: "loop"; readonly minutes: number }
  /** The scheduler is not used, and why. */
  | { readonly kind: "refused"; readonly reason: string }
  /** The scheduler or the loop failed. */
  | { readonly kind: "failed"; readonly detail: string }

/** What a reconcile may do beyond keeping an existing job as the settings say. */
export interface ReconcileOptions {
  /**
   * Register a job that is wanted and not there, or start the cloud loop (setup); false only keeps
   * an existing job current and takes it away when the settings no longer want it (a sync).
   */
  readonly bootstrap: boolean
  /** Take the job away whatever the settings say: `setup --undo`. */
  readonly undo?: boolean
  /** The run is a cloud setup run (`--cloud`), whatever the environment says. */
  readonly cloud?: boolean
  /** Decide and report without registering, removing or starting anything. */
  readonly dryRun?: boolean
}

const failed = (detail: string) => ({ kind: "failed", detail }) as const

/**
 * The cloud container's part, for a sync that is wanted: the home is marked as a cloud one when the
 * run says so (Codex Cloud gives a process no other signal; a run that wants no sync leaves nothing
 * behind), and the loop is started from the launcher, which setup writes first. The loop does the
 * work of a job, so no job is registered.
 */
const cloudLoop = (env: Env, folder: string, options: ReconcileOptions, wanted: boolean) =>
  Effect.gen(function* () {
    if (!wanted || !options.bootstrap) return { kind: "idle" } as const
    const dryRun = options.dryRun === true
    const minutes = yield* telemetrySyncInterval(env)
    if (dryRun) return { kind: "loop", minutes } as const
    const injected = yield* Effect.serviceOption(CloudLoop)
    if (Option.isNone(injected) && !(yield* ownsHome(env)))
      return { kind: "refused", reason: FOREIGN_HOME } as const
    if (options.cloud === true)
      yield* writeFileAtomic(join(folder, CLOUD_FILE), JSON.stringify({ cloud: true })).pipe(
        Effect.mapError((error) => new ScheduleFailed({ detail: error.message })),
      )
    const launcher = yield* writeLauncher(folder)
    const cli = existsSync(Bun.main) ? Bun.main : undefined
    yield* (Option.isSome(injected) ? injected.value : liveLoop).start(launcher, minutes, cli, env)
    return { kind: "loop", minutes } as const
  })

/** Takes the job, its record and the launcher away. */
const removeJob = (env: Env, folder: string) =>
  Effect.gen(function* () {
    const scheduler = yield* cronFor(env)
    if ("refused" in scheduler) return { kind: "refused", reason: scheduler.refused } as const
    yield* Effect.tryPromise({
      try: () => scheduler.cron.remove(SCHEDULE_TITLE),
      catch: (cause) => new ScheduleFailed({ detail: errorMessage(cause) }),
    })
    yield* Effect.try(() => {
      rmSync(join(folder, SCHEDULE_FILE), { force: true })
      rmSync(join(folder, LAUNCHER_FILE), { force: true })
      rmSync(join(folder, NOTICE_FILE), { force: true })
    }).pipe(Effect.ignore)
    return { kind: "removed" } as const
  })

const saveRegistered = (folder: string, registered: Registered) =>
  writeFileAtomic(join(folder, SCHEDULE_FILE), JSON.stringify(registered)).pipe(
    Effect.mapError((error) => new ScheduleFailed({ detail: error.message })),
  )

const reconcile = (env: Env, options: ReconcileOptions): Effect.Effect<ScheduleOutcome> =>
  Effect.gen(function* () {
    const folder = userTelemetryFolder(env)
    if (folder === undefined) return { kind: "idle" } as const
    const wanted = options.undo !== true && !optedOut(env) && (yield* telemetryAutosyncAny(env))
    if (options.cloud === true || inCloud(env))
      return yield* cloudLoop(env, folder, options, wanted)
    const registered = yield* readRegistered(folder)
    if (!wanted) {
      if (registered === undefined && (yield* launcherText(folder)) === undefined)
        return { kind: "idle" } as const
      return options.dryRun === true
        ? ({ kind: "removed" } as const)
        : yield* removeJob(env, folder)
    }
    const minutes = yield* telemetrySyncInterval(env)
    const pattern = syncCron(minutes)
    if (pattern === undefined)
      return yield* new ScheduleFailed({ detail: `${minutes} minutes has no cron pattern` })
    // The CLI that runs a registration is the one the launcher falls back on; a run that only keeps
    // the job current leaves the saved one.
    const cli = options.bootstrap && existsSync(Bun.main) ? Bun.main : registered?.cli
    const next: Registered = {
      minutes,
      cron: pattern,
      env: captured(env),
      ...(cli === undefined ? {} : { cli }),
    }
    if (
      registered !== undefined &&
      sameRegistration(registered, next) &&
      (yield* launcherText(folder)) === launcherSource
    ) {
      // The scheduler's entry does not hold the CLI, so a different one only changes the record.
      if (registered.cli !== next.cli && options.dryRun !== true)
        yield* saveRegistered(folder, next)
      return { kind: "current", minutes } as const
    }
    if (registered === undefined && !options.bootstrap) return { kind: "unscheduled" } as const
    const changed = registered === undefined ? {} : { previous: registered.minutes }
    if (options.dryRun === true)
      return { kind: "registered", minutes, pattern, ...changed } as const
    const scheduler = yield* cronFor(env)
    if ("refused" in scheduler) return { kind: "refused", reason: scheduler.refused } as const
    const launcher = yield* writeLauncher(folder)
    yield* Effect.tryPromise({
      try: () => scheduler.cron(launcher, pattern, SCHEDULE_TITLE),
      catch: (cause) => new ScheduleFailed({ detail: errorMessage(cause) }),
    })
    yield* saveRegistered(folder, next)
    return { kind: "registered", minutes, pattern, ...changed } as const
  }).pipe(Effect.catch((cause) => Effect.succeed(failed(errorDetail(cause)))))

/**
 * Keeps the one line a failed registration leaves (see {@link NOTICE_FILE}): a failure writes it,
 * and any outcome that is not a refusal (this run could not have tried) takes it away again.
 */
const keepNotice = (env: Env, outcome: ScheduleOutcome): Effect.Effect<void> => {
  const folder = userTelemetryFolder(env)
  if (folder === undefined || outcome.kind === "refused" || outcome.kind === "unscheduled")
    return Effect.void
  return outcome.kind === "failed"
    ? writeFileAtomic(
        join(folder, NOTICE_FILE),
        `${outcome.detail.replaceAll(/\s+/g, " ").trim()}\n`,
      ).pipe(Effect.ignore)
    : Effect.try(() => rmSync(join(folder, NOTICE_FILE), { force: true })).pipe(Effect.ignore)
}

/**
 * Brings the machine's background sync in line with the settings. One job serves every harness: it
 * is wanted while any integration has `telemetry.autosync` on and the environment does not opt out
 * of telemetry, and its period is `telemetry.syncInterval`. A wanted job is registered with
 * `Bun.cron` (crontab on Linux, a LaunchAgent on macOS, a Task Scheduler task on Windows; nothing
 * is written for them by hand) to run the launcher in the user-level telemetry folder, and again
 * when the period, the folders it saw or the launcher change, which a registration under the same
 * title replaces in place. A registration also saves the CLI that ran it beside the launcher, which
 * the launcher uses when it finds no installed one. A job that is no longer wanted, or `undo`, is
 * taken away with `Bun.cron.remove` together with the launcher and the record of it. In a cloud
 * container (see {@link inCloud}) no job is registered, since nothing there runs a scheduler: setup
 * starts the launcher as a loop instead. A missing `Bun.cron` and a home that is not the account's
 * own are `refused`, any other failure is `failed` and leaves a line for the next session start and
 * `telemetry` to show; nothing here fails the caller.
 */
export const reconcileSchedule = (
  env: Env,
  options: ReconcileOptions,
): Effect.Effect<ScheduleOutcome> =>
  reconcile(env, options).pipe(
    Effect.tap((outcome) => (options.dryRun === true ? Effect.void : keepNotice(env, outcome))),
  )

/**
 * One line for `telemetry` that says how the background sync runs on this machine: off, the job and
 * its period, the cloud loop, or on with no job yet, which the next session start registers (or the
 * line says why it could not).
 */
export const describeSchedule = (env: Env): Effect.Effect<string> =>
  Effect.gen(function* () {
    if (!(yield* telemetryAutosyncAny(env))) return "off"
    const minutes = yield* telemetrySyncInterval(env)
    if (inCloud(env))
      return `cloud: at the end of a turn and every ${minutes} minutes while the container lives`
    const folder = userTelemetryFolder(env)
    const registered = folder === undefined ? undefined : yield* readRegistered(folder)
    if (registered === undefined) {
      const failure = folder === undefined ? undefined : yield* registrationFailure(folder)
      if (failure !== undefined) return `on, but registering the job failed: ${failure}`
      const scheduler = yield* cronFor(env)
      return "refused" in scheduler
        ? `on, but no job is registered: ${scheduler.refused}`
        : "on, but no job is registered yet: the next session start registers it, or run `holyagent setup`"
    }
    const stale =
      registered.minutes === minutes
        ? ""
        : `; the setting says every ${minutes}, applied at the next setup or scheduled sync`
    return `job ${SCHEDULE_TITLE} every ${registered.minutes} minutes (${registered.cron})${stale}`
  })
