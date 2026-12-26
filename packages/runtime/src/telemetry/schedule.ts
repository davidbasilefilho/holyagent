import { existsSync, readFileSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"

import { syncCron } from "@holyagent/core/config/sync-interval.ts"
import { isBun, mainScript, semverOrder, spawnProcess } from "@holyagent/core/platform/index.ts"
import { writeFileAtomic } from "@holyagent/core/setup/atomic-file.ts"
import { homeDirectory } from "@holyagent/core/setup/environment.ts"
import { errorDetail, errorMessage } from "@holyagent/core/setup/errors.ts"
import { Context, Data, Effect, Option, Schema } from "effect"

import { version } from "../../../../package.json" with { type: "json" }
import { CLOUD_FILE, inCloud, userTelemetryFolder } from "./cloud.ts"
import {
  boundedLine,
  bunRuns,
  Cron,
  cronFor,
  FOREIGN_HOME,
  LAUNCHER_REFUSED,
  NOTICE_FILE,
  OWNER_ONLY,
  ownsHome,
  registrationFailure,
  SCHEDULE_FILE,
  SCHEDULE_TITLE,
  secureFolder,
} from "./job.ts"
import launcherSource from "./launcher.txt" with { type: "text" }
import { optedOut } from "./record.ts"
import { telemetryAutosyncAny, telemetrySyncInterval } from "./setting.ts"
import { cliFlaw, privateGroup } from "./trust.ts"

export { Cron, type CronApi, SCHEDULE_FILE, SCHEDULE_TITLE } from "./job.ts"
export { PrivateGroup } from "./trust.ts"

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

/**
 * What the cloud loop is started as: the launcher run by this Bun without the working directory's
 * `.env` file and with the CLI's own empty `bunfig.toml` (the file beside the CLI bundle `cli`), so
 * the repository a setup run happens to start in cannot add a preload or a script of its own to the
 * container's long-lived process, and with the home as its working directory.
 */
export const loopCommand = (
  launcher: string,
  minutes: number,
  cli: string | undefined,
  env: Env,
) => {
  const config = cli === undefined ? undefined : join(dirname(cli), "empty-bunfig.toml")
  return {
    cmd: [
      process.execPath,
      "--no-env-file",
      ...(config !== undefined && existsSync(config) ? [`--config=${config}`] : []),
      launcher,
      "--every",
      String(minutes),
      ...(cli === undefined ? [] : ["--cli", cli]),
    ],
    cwd: homeDirectory(env),
  }
}

const liveLoop: LoopApi = {
  start: (launcher, minutes, cli, env) =>
    Effect.try({
      try: () => {
        const { cmd, cwd } = loopCommand(launcher, minutes, cli, env)
        spawnProcess({
          cmd,
          cwd,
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

const Registered = Schema.Struct({
  minutes: Schema.Number,
  cron: Schema.String,
  /**
   * The CLI that registered the job, which the launcher falls back on when it finds no installed
   * one: a machine whose only HolyAgent runs through `bunx` or Codex's install has nothing to
   * find.
   */
  cli: Schema.optionalKey(Schema.String),
  /**
   * The Bun the scheduler starts the job with: `Bun.cron` writes the absolute path of the one that
   * registers it, which names a version's folder where a version manager installed it. A record
   * from before 0.5.1 has none.
   */
  bun: Schema.optionalKey(Schema.String),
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

const sameRegistration = (left: Registered, right: Registered): boolean =>
  left.minutes === right.minutes && left.cron === right.cron && bunRuns(left.bun)

const launcherText = (folder: string) =>
  Effect.try(() => readFileSync(join(folder, LAUNCHER_FILE), "utf8")).pipe(
    Effect.orElseSucceed((): string | undefined => undefined),
  )

/** The first line of the launcher file, which names the HolyAgent that wrote it. */
const launcherHeader = (by: string) => `// HolyAgent ${by} launcher\n`

/**
 * The launcher this version writes: the shipped text under a first line that names this version, so
 * an older HolyAgent can tell that the file is a newer one's (see {@link launcherState}).
 */
export const LAUNCHER_TEXT = `${launcherHeader(version)}${launcherSource}`

const HEADER = /^\/\/ HolyAgent (\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?) launcher\n/

/**
 * Whether the launcher on disk is this version's (`current`), a newer HolyAgent's (`newer`: an
 * older one that runs later leaves it alone, since replacing it would be a downgrade), or none or
 * an older or unknown one (`stale`: the file is written).
 */
const launcherState = (folder: string) =>
  Effect.map(launcherText(folder), (text): "current" | "newer" | "stale" => {
    if (text === LAUNCHER_TEXT) return "current"
    const by = text === undefined ? undefined : HEADER.exec(text)?.[1]
    return by !== undefined && semverOrder(by, version) > 0 ? "newer" : "stale"
  })

/**
 * Writes `text` to `name` in the user-level telemetry folder, owner only: the folder is made
 * `0o700` and tightened when it was not (see {@link secureFolder}), and the file is written whole
 * with `0o600`, replacing a link at its name and never following one.
 */
const put = (folder: string, name: string, text: string): Effect.Effect<void, ScheduleFailed> =>
  secureFolder(folder).pipe(
    Effect.andThen(writeFileAtomic(join(folder, name), text, OWNER_ONLY)),
    Effect.mapError((error) => new ScheduleFailed({ detail: error.message })),
  )

/**
 * Writes the launcher when the file is not this version's or a newer one's: a new version replaces
 * it.
 */
const writeLauncher = (folder: string): Effect.Effect<string, ScheduleFailed> =>
  launcherState(folder).pipe(
    Effect.flatMap((state) =>
      state === "stale" ? put(folder, LAUNCHER_FILE, LAUNCHER_TEXT) : Effect.void,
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
  /**
   * The CLI script that runs this reconcile, which a run that sets the job up (`bootstrap`) saves
   * as the one the launcher falls back on, when it passes {@link cliFlaw}. `mainScript()`, the
   * running script, unless a test gives one.
   */
  readonly cli?: string
}

/** A failure for the report: one short line, whatever the scheduler or the system said. */
const failed = (env: Env, detail: string) =>
  ({ kind: "failed", detail: boundedLine(detail, homeDirectory(env)) }) as const

/**
 * Why the cloud loop cannot start, or undefined when it can. The launcher is a Bun script that the
 * loop runs with this process's own executable, so on Node nothing would run it, and setup would
 * still say the loop started.
 */
export const loopRefusal = (runsOnBun: boolean): string | undefined =>
  runsOnBun
    ? undefined
    : "the cloud sync loop runs its launcher with Bun, and this CLI runs on Node: install Bun, then run setup again"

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
    const injected = yield* Effect.serviceOption(CloudLoop)
    // Refused the way a Node run without `Bun.cron` is, a dry run included.
    const refusal = Option.isNone(injected) ? loopRefusal(isBun()) : undefined
    if (refusal !== undefined) return { kind: "refused", reason: refusal } as const
    const minutes = yield* telemetrySyncInterval(env)
    if (dryRun) return { kind: "loop", minutes } as const
    if (Option.isNone(injected) && !(yield* ownsHome(env)))
      return { kind: "refused", reason: FOREIGN_HOME } as const
    if (options.cloud === true) yield* put(folder, CLOUD_FILE, JSON.stringify({ cloud: true }))
    const launcher = yield* writeLauncher(folder)
    const own = options.cli ?? mainScript()
    const cli =
      cliFlaw(own, homeDirectory(env), yield* privateGroup) === undefined ? own : undefined
    yield* (Option.isSome(injected) ? injected.value : liveLoop).start(launcher, minutes, cli, env)
    return { kind: "loop", minutes } as const
  })

/**
 * Takes the job, its record and the launcher away. `recorded` is whether a record or a launcher was
 * there: with none (an entry whose files were deleted, which would otherwise run and fail every
 * period) the scheduler is still asked to remove the entry, which it does when there is none, and a
 * refusal or a failure of that is not reported, since the run had nothing to say about it.
 */
const removeJob = (env: Env, folder: string, recorded: boolean) =>
  Effect.gen(function* () {
    const scheduler = yield* cronFor(env)
    if ("refused" in scheduler)
      return recorded
        ? ({ kind: "refused", reason: scheduler.refused } as const)
        : ({ kind: "idle" } as const)
    const removal = Effect.tryPromise({
      try: () => scheduler.cron.remove(SCHEDULE_TITLE),
      catch: (cause) => new ScheduleFailed({ detail: errorMessage(cause) }),
    })
    if (recorded) yield* removal
    else yield* removal.pipe(Effect.ignore)
    yield* Effect.try(() => {
      rmSync(join(folder, SCHEDULE_FILE), { force: true })
      rmSync(join(folder, LAUNCHER_FILE), { force: true })
      rmSync(join(folder, NOTICE_FILE), { force: true })
    }).pipe(Effect.ignore)
    return recorded ? ({ kind: "removed" } as const) : ({ kind: "idle" } as const)
  })

const saveRegistered = (folder: string, registered: Registered) =>
  put(folder, SCHEDULE_FILE, JSON.stringify(registered))

const reconcile = (env: Env, options: ReconcileOptions): Effect.Effect<ScheduleOutcome> =>
  Effect.gen(function* () {
    const folder = userTelemetryFolder(env)
    if (folder === undefined) return { kind: "idle" } as const
    const wanted = options.undo !== true && !optedOut(env) && (yield* telemetryAutosyncAny(env))
    if (options.cloud === true || inCloud(env))
      return yield* cloudLoop(env, folder, options, wanted)
    const registered = yield* readRegistered(folder)
    if (!wanted) {
      const recorded = registered !== undefined || (yield* launcherText(folder)) !== undefined
      // An undo asks the scheduler even when nothing is recorded: the entry may outlive its files.
      if (!recorded && options.undo !== true) return { kind: "idle" } as const
      if (options.dryRun === true)
        return recorded ? ({ kind: "removed" } as const) : ({ kind: "idle" } as const)
      return yield* removeJob(env, folder, recorded)
    }
    // A home that is not the account's own (a sandbox, a `HOLYAGENT_HOME`, a folder a project set
    // up) is nothing to write in: its folder may be a link to the account's own, and the scheduler
    // would start the job as the account with its own home. Nothing is written or tightened first.
    if (Option.isNone(yield* Effect.serviceOption(Cron)) && !(yield* ownsHome(env)))
      return { kind: "refused", reason: FOREIGN_HOME } as const
    const minutes = yield* telemetrySyncInterval(env)
    const pattern = syncCron(minutes)
    if (pattern === undefined)
      return yield* new ScheduleFailed({ detail: `${minutes} minutes has no cron pattern` })
    // Only a run that sets the job up (setup, `telemetry register`) decides which CLI the record
    // holds, and only when it passes `cliFlaw`; every other run (`telemetry sync`, `telemetry
    // scheduled`) keeps it as it is, so a stray run cannot point the job elsewhere or churn the
    // scheduler's entry. No folder of a run's environment is saved: the job looks for a CLI in the
    // account's standard folders alone.
    const own = options.cli ?? mainScript()
    const cli =
      options.bootstrap && cliFlaw(own, homeDirectory(env), yield* privateGroup) === undefined
        ? own
        : registered?.cli
    const next: Registered = {
      minutes,
      cron: pattern,
      ...(cli === undefined ? {} : { cli }),
      bun: process.execPath,
    }
    if (
      registered !== undefined &&
      sameRegistration(registered, next) &&
      (yield* launcherState(folder)) !== "stale"
    ) {
      if (options.dryRun !== true) {
        // The scheduler's entry does not hold the CLI, so a different one only changes the record.
        // A job that is current still has its folder and files tightened if they were left open.
        // The Bun the entry names stays the recorded one, since nothing was registered.
        if (registered.cli !== next.cli)
          yield* saveRegistered(folder, {
            ...next,
            ...(registered.bun === undefined ? {} : { bun: registered.bun }),
          })
        else yield* secureFolder(folder)
      }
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
  }).pipe(Effect.catch((cause) => Effect.succeed(failed(env, errorDetail(cause)))))

/**
 * Keeps the one line a failed registration leaves (see {@link NOTICE_FILE}): a failure writes it,
 * and any outcome that is not a refusal (this run could not have tried) takes it away again, unless
 * the launcher wrote it (see {@link LAUNCHER_REFUSED}): that line is about the files the job found
 * at its last run, which a registration says nothing of, and the launcher removes it itself when a
 * sync refuses nothing.
 */
const keepNotice = (env: Env, outcome: ScheduleOutcome): Effect.Effect<void> =>
  Effect.gen(function* () {
    const folder = userTelemetryFolder(env)
    if (folder === undefined || outcome.kind === "refused" || outcome.kind === "unscheduled") return
    // A home that is not the account's own is left alone here too (see `reconcile`): its folder may
    // be a link to another one, whose files this would remove.
    if (Option.isNone(yield* Effect.serviceOption(Cron)) && !(yield* ownsHome(env))) return
    yield* noticeFor(folder, env, outcome)
  })

// Writes the line of a failed registration, or takes a registration's line away after any other outcome.
const noticeFor = (folder: string, env: Env, outcome: ScheduleOutcome): Effect.Effect<void> =>
  outcome.kind === "failed"
    ? put(folder, NOTICE_FILE, `${boundedLine(outcome.detail, homeDirectory(env))}\n`).pipe(
        Effect.ignore,
      )
    : Effect.try(() => {
        const file = join(folder, NOTICE_FILE)
        if (!readFileSync(file, "utf8").startsWith(LAUNCHER_REFUSED)) rmSync(file, { force: true })
      }).pipe(Effect.ignore)

/**
 * Brings the machine's background sync in line with the settings. One job serves every harness: it
 * is wanted while any integration has `telemetry.autosync` on and the environment does not opt out
 * of telemetry, and its period is `telemetry.syncInterval`. A wanted job is registered with
 * `Bun.cron` (crontab on Linux, a LaunchAgent on macOS, a Task Scheduler task on Windows; nothing
 * is written for them by hand) to run the launcher in the user-level telemetry folder, and again
 * when the period or the launcher changes or the Bun it was registered with is gone, which a
 * registration under the same title replaces in place. A registration also saves the CLI that ran
 * it beside the launcher, which the launcher uses when it finds no installed one. A job that is no
 * longer wanted, or `undo`, is taken away with `Bun.cron.remove` together with the launcher and the
 * record of it. In a cloud container (see {@link inCloud}) no job is registered, since nothing there
 * runs a scheduler: setup starts the launcher as a loop instead. A missing `Bun.cron` and a home
 * that is not the account's own are `refused`, any other failure is `failed` and leaves a line for
 * the next session start and `telemetry` to show; nothing here fails the caller.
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
    const failure = folder === undefined ? undefined : yield* registrationFailure(folder)
    if (registered === undefined) {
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
    const refused =
      failure === undefined
        ? ""
        : failure.startsWith(LAUNCHER_REFUSED)
          ? `; ${failure}`
          : `; the last registration failed: ${failure}`
    const gone = bunRuns(registered.bun)
      ? ""
      : "; the Bun it was registered with is gone, so it does not run until the next session start registers it again"
    return `job ${SCHEDULE_TITLE} every ${registered.minutes} minutes (${registered.cron})${stale}${gone}${refused}`
  })
