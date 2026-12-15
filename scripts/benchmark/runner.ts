import { join } from "node:path"

import { Effect } from "effect"

import type { ConditionSetup } from "./conditions.ts"
import { isolationViolations, sandboxSettings, sessionExtras } from "./conditions.ts"
import type {
  BenchmarkFile,
  CaptureFailed,
  ExportFailed,
  HarnessFailed,
  RecordExists,
  RecordInvalid,
  WorkspaceFailed,
} from "./errors.ts"
import type { Harness } from "./harness.ts"
import type { Attempt, CaptureReport, Cell, Condition, Manifest } from "./schema.ts"
import {
  CACHE_DIR,
  roundCacheDirectory,
  SETTINGS_FILE,
  ensureDirectory,
  fileExists,
  MANIFEST_FILE,
  removePath,
  runDirectory,
  SESSION_FILE,
  WORKSPACE_DIR,
  writeCapture,
  writeManifest,
  writeText,
} from "./store.ts"

/** One condition of a round: what its sessions load and how its cell names HolyAgent. */
export interface ConditionPlan {
  readonly condition: Condition
  readonly holyagent: Cell["holyagent"]
  readonly setup: ConditionSetup
  /** The hash of the frontend-design skill the baseline loads; absent for the HolyAgent run. */
  readonly frontendDesignHash: string | undefined
}

/** How long one session may run by default: five visions with background agents take most of it. */
export const DEFAULT_TIMEOUT_MINUTES = 90

/**
 * The longest a run waits for the plan allowance to reset by default: one 5-hour window, with room
 * for the margin and for a reset time stated a little late.
 */
export const DEFAULT_MAX_WAIT_MINUTES = 330

/** How long past the stated reset time a run waits before it resumes. */
export const PLAN_LIMIT_MARGIN_MS = 2 * 60_000

/** How a rate-limited session is retried: waits double from `baseMs` up to `maxMs`. */
export interface Backoff {
  readonly maxAttempts: number
  readonly baseMs: number
  readonly maxMs: number
}

/** Everything a round is run from. */
export interface RoundConfig {
  readonly round: string
  readonly type: Cell["type"]
  readonly model: string
  readonly effort: Cell["effort"]
  readonly repeats: number
  /** The output folder; each run is `<out>/<round>/<runId>`. */
  readonly out: string
  /** The conditions of the round; a repeat runs each of them once, in this order. */
  readonly plans: ReadonlyArray<ConditionPlan>
  readonly prompt: { readonly version: string; readonly text: string; readonly hash: string }
  readonly starter: { readonly version: string; readonly dir: string; readonly hash: string }
  readonly harnessVersion: string
  /** How long one session may run before it is stopped. */
  readonly timeoutMs: number
  /** The directories of the binaries a session runs, opened for reading inside the sandbox. */
  readonly toolchainDirs: ReadonlyArray<string>
  readonly backoff: Backoff
  /**
   * The longest a run waits for a plan limit to reset ({@link PLAN_LIMIT_MARGIN_MS} included). A
   * limit that resets later, or states no reset time, stops the round.
   */
  readonly maxWaitMs: number
}

/** The effects a round needs from its surroundings; tests replace them. */
export interface RunnerDeps {
  readonly harness: Harness
  /**
   * Makes the fresh folder a run works in from the starter, installing its dependencies through the
   * round's shared install cache (which only the runner writes).
   */
  readonly prepare: (
    starter: string,
    workspace: string,
    cacheDirectory: string,
  ) => Effect.Effect<unknown, WorkspaceFailed>
  /** Captures a finished run's gates and files. */
  readonly capture: (input: {
    readonly runId: string
    readonly runDirectory: string
    readonly workspace: string
  }) => Effect.Effect<CaptureReport, CaptureFailed | BenchmarkFile>
  /**
   * Copies the committable part of a finished and captured run into the repository. A failure is
   * logged and does not stop the round: the export command repeats it for any run later.
   */
  readonly exportRun?: (input: {
    readonly round: string
    readonly runId: string
  }) => Effect.Effect<void, BenchmarkFile | RecordInvalid | ExportFailed>
  readonly sleep: (ms: number) => Effect.Effect<void>
  readonly now: () => Date
  readonly log: (line: string) => Effect.Effect<void>
}

/** Why a round ended before its last run. */
export interface Stop {
  readonly reason: "plan-limit" | "rate-limit" | "isolation-violation"
  readonly runId: string
  readonly detail: string
  /** When the plan allowance resets, when the session said. */
  readonly resetsAt: string | undefined
}

/** What a call of {@link runRound} did. */
export interface RoundOutcome {
  /** The runs this call finished, in order. */
  readonly finished: ReadonlyArray<string>
  /** The runs it left alone because they were finished already. */
  readonly skipped: ReadonlyArray<string>
  /** Set when the round stopped early; the runs not reached are run by calling again. */
  readonly stopped: Stop | undefined
}

/** The name of a run: its condition, type and repeat. */
export const runIdOf = (condition: Condition, type: Cell["type"], repeat: number) =>
  `${condition}-${type}-r${repeat}`

/**
 * The wait before the try after `attempt` (1 for the first try): doubling, capped, never short of
 * what the service asked.
 */
export const backoffDelay = (backoff: Backoff, attempt: number, retryAfterMs: number | undefined) =>
  Math.max(retryAfterMs ?? 0, Math.min(backoff.maxMs, backoff.baseMs * 2 ** (attempt - 1)))

const timestamp = (date: Date) => date.toISOString().replace(/\.\d+Z$/, "Z")

/** What one cell left behind: whether it has a manifest now, and the stop that ended the round. */
interface CellResult {
  readonly recorded: boolean
  readonly stop: Stop | undefined
}

/**
 * How long to wait for a plan limit that resets at `resetsAt`, margin included; undefined when no
 * usable reset time was stated.
 */
export const planLimitWait = (resetsAt: string | undefined, now: Date) => {
  const reset = resetsAt === undefined ? Number.NaN : Date.parse(resetsAt)
  return Number.isNaN(reset) ? undefined : Math.max(0, reset - now.getTime()) + PLAN_LIMIT_MARGIN_MS
}

/** A stop that left no record: the run is repeated when the round is called again. */
const stopped = (stop: Stop): CellResult => ({ recorded: false, stop })

type RunnerError =
  | BenchmarkFile
  | CaptureFailed
  | HarnessFailed
  | RecordExists
  | RecordInvalid
  | WorkspaceFailed

/**
 * Runs one cell of a round: tries the session until it finishes or a limit stops it, then writes
 * the manifest and captures. Returns the stop that ended the round, or undefined when the run was
 * finished and recorded.
 */
const runCell = (config: RoundConfig, deps: RunnerDeps, plan: ConditionPlan, repeat: number) =>
  Effect.gen(function* () {
    const runId = runIdOf(plan.condition, config.type, repeat)
    const dir = runDirectory(config.out, config.round, runId)
    const workspace = join(dir, WORKSPACE_DIR)
    const attempts: Array<Attempt> = []
    const runStarted = deps.now()
    // The tries that hit the rate limit use up the backoff; a wait for the plan allowance does not.
    let rateLimited = 0
    let waitedFor: string | undefined
    for (let attempt = 1; ; attempt += 1) {
      // A try that was rate limited left its folder behind; each try starts from a fresh copy.
      yield* removePath(dir)
      yield* ensureDirectory(dir)
      const promptFile = join(dir, "prompt.md")
      yield* writeText(promptFile, config.prompt.text)
      // The round's shared cache, outside the run folder that each try clears, serves only the
      // runner's own install before the session: the starter's dependencies download once for the
      // round. The session never writes it, so no run can influence the next through it.
      const sharedCache = roundCacheDirectory(config.out, config.round)
      yield* ensureDirectory(sharedCache)
      yield* deps.prepare(config.starter.dir, workspace, sharedCache)
      // The session's own cache, inside the run, is the only install cache it may write.
      const cache = join(dir, CACHE_DIR)
      yield* ensureDirectory(cache)
      const settingsFile = join(dir, SETTINGS_FILE)
      yield* writeText(
        settingsFile,
        `${JSON.stringify(sandboxSettings(cache, [...config.toolchainDirs, ...plan.setup.pluginDirs]), undefined, 2)}\n`,
      )
      const attemptStarted = deps.now()
      yield* deps.log(`${runId}: starting try ${attempt}`)
      const outcome = yield* deps.harness.run({
        cwd: workspace,
        promptFile,
        sessionLog: join(dir, SESSION_FILE),
        model: config.model,
        effort: config.effort,
        setup: plan.setup,
        timeoutMs: config.timeoutMs,
        settingsFile,
        env: sessionExtras(cache),
      })
      const attemptEnded = deps.now()
      if (outcome._tag === "PlanLimit") {
        // Wait out a reset the session stated, unless it is too far away or already waited for
        // (a limit that outlasts its own stated reset would loop).
        const wait = planLimitWait(outcome.resetsAt, attemptEnded)
        if (wait === undefined || wait > config.maxWaitMs || outcome.resetsAt === waitedFor) {
          yield* removePath(dir)
          return stopped({
            reason: "plan-limit",
            runId,
            detail: outcome.detail,
            resetsAt: outcome.resetsAt,
          })
        }
        waitedFor = outcome.resetsAt
        attempts.push({
          startedAt: timestamp(attemptStarted),
          endedAt: timestamp(attemptEnded),
          outcome: "plan-limit",
          backoffMs: wait,
        })
        yield* deps.log(
          `${runId}: plan limit, waiting ${Math.ceil(wait / 60_000)} min until ${outcome.resetsAt} and ${PLAN_LIMIT_MARGIN_MS / 60_000} min more, then resuming the run`,
        )
        yield* deps.sleep(wait)
        continue
      }
      if (outcome._tag === "RateLimited") {
        rateLimited += 1
        if (rateLimited >= config.backoff.maxAttempts) {
          yield* removePath(dir)
          return stopped({
            reason: "rate-limit",
            runId,
            detail: `still rate limited after ${rateLimited} tries: ${outcome.detail}`,
            resetsAt: undefined,
          })
        }
        const wait = backoffDelay(config.backoff, rateLimited, outcome.retryAfterMs)
        attempts.push({
          startedAt: timestamp(attemptStarted),
          endedAt: timestamp(attemptEnded),
          outcome: "rate-limited",
          backoffMs: wait,
        })
        yield* deps.log(`${runId}: rate limited, waiting ${Math.round(wait / 1000)} s`)
        yield* deps.sleep(wait)
        continue
      }
      attempts.push({
        startedAt: timestamp(attemptStarted),
        endedAt: timestamp(attemptEnded),
        outcome: "finished",
      })
      const broken = isolationViolations(plan.condition, outcome.loaded)
      const status = broken.length > 0 ? "isolation-violation" : outcome.status
      const detail = broken.length > 0 ? broken.join("; ") : outcome.detail
      const manifest: Manifest = {
        schemaVersion: 1,
        runId,
        round: config.round,
        condition: plan.condition,
        cell: {
          holyagent: plan.holyagent,
          harness: { name: deps.harness.name, version: config.harnessVersion },
          model: config.model,
          effort: config.effort,
          type: config.type,
          promptVersion: config.prompt.version,
          starterVersion: config.starter.version,
          repeat,
        },
        hashes: {
          prompt: config.prompt.hash,
          starter: config.starter.hash,
          ...(plan.frontendDesignHash === undefined
            ? {}
            : { frontendDesign: plan.frontendDesignHash }),
        },
        startedAt: timestamp(runStarted),
        endedAt: timestamp(attemptEnded),
        timeoutMs: config.timeoutMs,
        exit: {
          status,
          code: outcome.exitCode,
          ...(detail === undefined ? {} : { detail }),
        },
        turns: outcome.turns,
        tokens: outcome.tokens,
        costUsd: outcome.costUsd,
        ...(outcome.loaded === undefined ? {} : { loaded: outcome.loaded }),
        attempts,
      }
      yield* writeManifest(dir, manifest)
      yield* deps.log(`${runId}: ${status}`)
      if (status === "isolation-violation")
        return {
          recorded: true,
          stop: {
            reason: "isolation-violation",
            runId,
            detail: detail ?? "",
            resetsAt: undefined,
          },
        } satisfies CellResult
      yield* deps.capture({ runId, runDirectory: dir, workspace }).pipe(
        Effect.flatMap((report) => writeCapture(dir, report)),
        Effect.catchTag("CaptureFailed", (error) =>
          deps.log(
            `${runId}: capture did not run (${error.message}); run the capture command later`,
          ),
        ),
      )
      if (deps.exportRun !== undefined)
        yield* deps
          .exportRun({ round: config.round, runId })
          .pipe(
            Effect.catch((error) =>
              deps.log(
                `${runId}: export did not run (${error.message}); run the export command later`,
              ),
            ),
          )
      return { recorded: true, stop: undefined } satisfies CellResult
    }
  })

/**
 * Runs a round serially, one run per condition for each repeat: HolyAgent at its commit, then the
 * baseline. A run that has a manifest already is left alone, so a stopped round continues where it
 * stopped and a finished run is never run or written again. A rate-limited session is retried with
 * a growing wait; a plan limit, a rate limit that outlasts the tries, or a broken isolation stops
 * the round, and the run in progress leaves no record, so calling again repeats it.
 */
export const runRound = (
  config: RoundConfig,
  deps: RunnerDeps,
): Effect.Effect<RoundOutcome, RunnerError> =>
  Effect.gen(function* () {
    const finished: Array<string> = []
    const skipped: Array<string> = []
    for (let repeat = 1; repeat <= config.repeats; repeat += 1) {
      for (const plan of config.plans) {
        const runId = runIdOf(plan.condition, config.type, repeat)
        const dir = runDirectory(config.out, config.round, runId)
        if (yield* fileExists(join(dir, MANIFEST_FILE))) {
          skipped.push(runId)
          continue
        }
        const result = yield* runCell(config, deps, plan, repeat)
        if (result.recorded) finished.push(runId)
        if (result.stop !== undefined) return { finished, skipped, stopped: result.stop }
      }
    }
    return { finished, skipped, stopped: undefined }
  })
