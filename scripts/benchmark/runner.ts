import { join } from "node:path"

import { Effect, Semaphore } from "effect"

import { a11ySession, type SessionBrowser } from "./a11y.ts"
import type { ConditionSetup } from "./conditions.ts"
import { isolationViolations, sessionExtras, sessionSettingsText } from "./conditions.ts"
import type {
  BenchmarkFile,
  CaptureFailed,
  HarnessFailed,
  PreflightFailed,
  RecordExists,
  RecordInvalid,
  WorkspaceFailed,
} from "./errors.ts"
import { RoundTypeMismatch } from "./errors.ts"
import type { Harness } from "./harness.ts"
import type { SessionMetrics } from "./metrics.ts"
import { preflightCondition, type PreflightOptions } from "./preflight.ts"
import { findReusable, type Reusable, type Wanted } from "./reuse.ts"
import type {
  Attempt,
  BuildIdentity,
  CaptureReport,
  Cell,
  Condition,
  Manifest,
  RenderEnvironment,
} from "./schema.ts"
import { loadsHolyAgent } from "./schema.ts"
import {
  CACHE_DIR,
  copyRunFolder,
  roundCacheDirectory,
  roundInvalidReason,
  SETTINGS_FILE,
  ensureDirectory,
  fileExists,
  listRuns,
  MANIFEST_FILE,
  removePath,
  runDirectory,
  SESSION_FILE,
  WORKSPACE_DIR,
  writeCapture,
  writeManifest,
  writeMetrics,
  writeRunTelemetry,
  writeText,
} from "./store.ts"
import {
  buildRunTelemetry,
  collectRecords,
  readRunRecords,
  WORKSPACE_TELEMETRY,
  writeRound,
} from "./telemetry.ts"
import { SUBAGENTS_DIR } from "./transcripts.ts"
import { clearSetupPosture, writeSetupPosture } from "./workspace.ts"

/** One condition of a round: what its sessions load and how its cell names HolyAgent. */
export interface ConditionPlan {
  readonly condition: Condition
  readonly holyagent: Cell["holyagent"]
  readonly setup: ConditionSetup
  /** The hash of the frontend-design skill the baseline loads; absent for the HolyAgent run. */
  readonly frontendDesignHash: string | undefined
  /** What identifies the HolyAgent build the run loads, for its telemetry; absent for the baseline. */
  readonly build?: BuildIdentity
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
  /** The artifact type every run of the round builds (`types/registry.ts`). */
  readonly type: Cell["type"]
  readonly model: string
  readonly effort: Cell["effort"]
  readonly repeats: number
  /** How many sessions run at once; 1 when absent. */
  readonly parallel?: number
  /** The output folder; each run is `<out>/<round>/<runId>`. */
  readonly out: string
  /** The conditions of the round; a repeat runs each of them once, in this order. */
  readonly plans: ReadonlyArray<ConditionPlan>
  /**
   * The prompt every session of the round reads, byte for byte, the vision briefs composed in; the
   * hash is that of this text. `briefs` names the set it carries, absent for a prompt of the rounds
   * before the briefs.
   */
  readonly prompt: {
    readonly version: string
    readonly text: string
    readonly hash: string
    readonly briefs?: { readonly version: string; readonly hash: string }
  }
  readonly starter: { readonly version: string; readonly dir: string; readonly hash: string }
  readonly harnessVersion: string
  /** How long one session may run before it is stopped. */
  readonly timeoutMs: number
  /** The directories of the binaries a session runs, opened for reading inside the sandbox. */
  readonly toolchainDirs: ReadonlyArray<string>
  /** Hosts the type's install needs besides the package registry; absent or empty adds none. */
  readonly sandboxHosts?: ReadonlyArray<string>
  readonly backoff: Backoff
  /**
   * The longest a run waits for a plan limit to reset ({@link PLAN_LIMIT_MARGIN_MS} included). A
   * limit that resets later, or states no reset time, stops the round.
   */
  readonly maxWaitMs: number
  /**
   * Whether a baseline run of an earlier round whose cell is unchanged stands in for a new one (see
   * {@link findReusable}); false runs every baseline again.
   */
  readonly reuse: boolean
  /** The preflight each condition passes before its first run; undefined skips it. */
  readonly preflight: PreflightOptions | undefined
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
  /**
   * Finds the Chromium a starter's axe check (`check:a11y`) starts in the sandbox, so the session
   * may read it and finds it by name; the machine's own by default. A starter with no such check
   * asks for nothing.
   */
  readonly browser?: () => SessionBrowser | undefined
  /**
   * Probes the browser capture and the judge's kit use: the executable found, its version and
   * whether a headless launch succeeded. Each run's manifest records the answer; absent records
   * none.
   */
  readonly render?: () => Effect.Effect<RenderEnvironment>
  /** Captures a finished run's gates and files. */
  readonly capture: (input: {
    readonly runId: string
    readonly runDirectory: string
    readonly workspace: string
  }) => Effect.Effect<CaptureReport, CaptureFailed | BenchmarkFile>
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
  /** The runs it took from an earlier round instead of running them, each with where from. */
  readonly reused: ReadonlyArray<{ readonly runId: string; readonly from: string }>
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

/** The cell, the input hashes and the time limit of the run `repeat` of `plan` in this round. */
const wantedRun = (
  config: RoundConfig,
  deps: RunnerDeps,
  plan: ConditionPlan,
  repeat: number,
): Wanted => ({
  cell: {
    holyagent: plan.holyagent,
    harness: { name: deps.harness.name, version: config.harnessVersion },
    model: config.model,
    effort: config.effort,
    type: config.type,
    promptVersion: config.prompt.version,
    ...(config.prompt.briefs === undefined ? {} : { briefsVersion: config.prompt.briefs.version }),
    starterVersion: config.starter.version,
    repeat,
  },
  hashes: {
    prompt: config.prompt.hash,
    starter: config.starter.hash,
    ...(config.prompt.briefs === undefined ? {} : { briefs: config.prompt.briefs.hash }),
    ...(plan.frontendDesignHash === undefined ? {} : { frontendDesign: plan.frontendDesignHash }),
  },
  timeoutMs: config.timeoutMs,
})

/**
 * What a finished session's measurements say the round's reader should look at before the next run
 * spends anything: agents it started and never saw end (their work may be lost, as the first round
 * lost its visions) and tool calls the sandbox refused.
 */
const metricsWarnings = (metrics: SessionMetrics, status: string) => [
  ...(status === "completed" && metrics.subagents.unfinished > 0
    ? [
        `warning: ${metrics.subagents.unfinished} of ${metrics.subagents.spawned} subagents never reported an end, so the session may have lost their work`,
      ]
    : []),
  ...(metrics.permissionDenials.total > 0
    ? [
        `warning: ${metrics.permissionDenials.total} tool calls were denied (${Object.keys(metrics.permissionDenials.byTool).join(", ")}); read session.jsonl`,
      ]
    : []),
  ...(metrics.transcripts !== undefined && metrics.transcripts.missing > 0
    ? [
        `warning: ${metrics.transcripts.missing} of ${metrics.subagents.spawned} subagents left no transcript to copy, so their output tokens and cost are measured from the stream alone`,
      ]
    : []),
]

/** A stop that left no record: the run is repeated when the round is called again. */
const stopped = (stop: Stop): CellResult => ({ recorded: false, stop })

type RunnerError =
  | BenchmarkFile
  | CaptureFailed
  | HarnessFailed
  | PreflightFailed
  | RecordExists
  | RecordInvalid
  | RoundTypeMismatch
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
      const a11y = yield* a11ySession(config.starter.dir, deps.browser)
      yield* writeText(
        settingsFile,
        sessionSettingsText(
          cache,
          [...config.toolchainDirs, ...a11y.readable],
          plan.setup,
          config.sandboxHosts,
        ),
      )
      // A HolyAgent run records its own hook and CLI telemetry: this folder opts the workspace in,
      // so the runtime records into it and not into the account's telemetry (the agent and the
      // person running the round take no step). The baseline has no HolyAgent to record.
      if (loadsHolyAgent(plan.condition))
        yield* ensureDirectory(join(workspace, WORKSPACE_TELEMETRY))
      // The session starts set up the way a person who installed the condition has it.
      yield* writeSetupPosture(workspace, plan.setup)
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
        env: { ...sessionExtras(cache), ...a11y.env, ...plan.setup.environment },
        subagentsDirectory: join(dir, SUBAGENTS_DIR),
      })
      yield* clearSetupPosture(workspace, plan.setup)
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
      const wanted = wantedRun(config, deps, plan, repeat)
      const render = deps.render === undefined ? undefined : yield* deps.render()
      const manifest: Manifest = {
        schemaVersion: 1,
        runId,
        round: config.round,
        condition: plan.condition,
        cell: wanted.cell,
        hashes: wanted.hashes,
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
        ...(render === undefined ? {} : { render }),
        attempts,
      }
      // The measurements go first: a run counts as finished once its manifest is there, and the
      // spend is already paid, so a record that cannot be written is logged and never fails the run.
      yield* writeMetrics(dir, runId, outcome.metrics).pipe(
        Effect.catchTags({
          BenchmarkFile: (error) => deps.log(`${runId}: metrics not written (${error.message})`),
          RecordExists: (error) => deps.log(`${runId}: metrics not written (${error.message})`),
          RecordInvalid: (error) => deps.log(`${runId}: metrics not written (${error.message})`),
        }),
      )
      // Then the telemetry: the stream's measurements beside the run's own HolyAgent records. Like
      // the metrics, a record that cannot be written is logged and never fails the run.
      yield* Effect.gen(function* () {
        const collected = loadsHolyAgent(plan.condition)
          ? yield* collectRecords(dir, workspace)
          : false
        const records = collected ? yield* readRunRecords(dir) : []
        yield* writeRunTelemetry(
          dir,
          buildRunTelemetry({
            runId,
            condition: plan.condition,
            build: plan.build,
            startedAtMs: outcome.startedAtMs ?? attemptStarted.getTime(),
            metrics: outcome.metrics,
            phases: outcome.phases,
            records,
          }),
        )
        if (loadsHolyAgent(plan.condition) && status === "completed" && records.length === 0)
          yield* deps.log(
            `${runId}: warning: no HolyAgent telemetry was recorded, so the run's hooks and CLI left no records`,
          )
      }).pipe(
        Effect.catchTags({
          BenchmarkFile: (error) => deps.log(`${runId}: telemetry not written (${error.message})`),
          RecordExists: (error) => deps.log(`${runId}: telemetry not written (${error.message})`),
          RecordInvalid: (error) => deps.log(`${runId}: telemetry not written (${error.message})`),
        }),
      )
      yield* writeManifest(dir, manifest)
      yield* deps.log(`${runId}: ${status}`)
      for (const line of metricsWarnings(outcome.metrics, status))
        yield* deps.log(`${runId}: ${line}`)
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
      return { recorded: true, stop: undefined } satisfies CellResult
    }
  })

/**
 * Takes a stored run of an earlier round as this round's run: its folder is copied, and the new
 * manifest is the stored one with this round's name and `reusedFrom`, written last so a copy that
 * was cut short leaves no record and is made again.
 */
const reuseCell = (config: RoundConfig, deps: RunnerDeps, found: Reusable) =>
  Effect.gen(function* () {
    const dir = runDirectory(config.out, config.round, found.runId)
    yield* removePath(dir)
    yield* copyRunFolder(found.dir, dir)
    yield* writeManifest(dir, {
      ...found.manifest,
      round: config.round,
      reusedFrom: { round: found.round, runId: found.runId },
    })
    yield* deps.log(`${found.runId}: reused from ${found.round}, no session run`)
  })

/** What a round does with one cell: nothing (it is finished), reuse a stored run, or run it. */
type CellPlan =
  | { readonly action: "skip" }
  | { readonly action: "reuse"; readonly found: Reusable }
  | { readonly action: "run" }

/**
 * Runs a round, one run per condition for each repeat: HolyAgent at its commit, then the baseline,
 * `config.parallel` of them at a time, so the two of a repeat can share the machine alike. A run
 * that has a manifest already is left alone, so a stopped round continues where it stopped and a
 * finished run is never run or written again. A baseline whose cell an earlier round ran unchanged
 * is reused instead of run (`config.reuse`). Before the first run of a condition that has anything
 * to run, a short preflight session checks the sandbox, settings, plugin and toolchain
 * (`config.preflight`). A rate-limited session is retried with a growing wait; a plan limit, a rate
 * limit that outlasts the tries, or a broken isolation stops the round, and the run in progress
 * leaves no record, so calling again repeats it.
 */
export const runRound = (
  config: RoundConfig,
  deps: RunnerDeps,
): Effect.Effect<RoundOutcome, RunnerError> =>
  Effect.gen(function* () {
    const finished: Array<string> = []
    const skipped: Array<string> = []
    const reused: Array<{ runId: string; from: string }> = []
    const listed = yield* listRuns(config.out)
    // A round holds one type: its evaluation has one category, so another type's runs are refused.
    const existing = [
      ...new Set(
        listed.flatMap((run) =>
          run.round === config.round && "schemaVersion" in run.manifest
            ? [run.manifest.cell.type]
            : [],
        ),
      ),
    ]
    if (existing.some((type) => type !== config.type))
      return yield* new RoundTypeMismatch({
        round: config.round,
        type: config.type,
        existing: existing.toSorted(),
      })
    const stored = config.reuse ? listed : []
    const invalid = new Map<string, string>()
    for (const round of new Set(stored.map((run) => run.round))) {
      const reason = yield* roundInvalidReason(config.out, round)
      if (reason !== undefined) invalid.set(round, reason)
    }
    const cells: Array<{ plan: ConditionPlan; repeat: number; todo: CellPlan }> = []
    for (let repeat = 1; repeat <= config.repeats; repeat += 1) {
      for (const plan of config.plans) {
        const runId = runIdOf(plan.condition, config.type, repeat)
        if (yield* fileExists(join(runDirectory(config.out, config.round, runId), MANIFEST_FILE))) {
          cells.push({ plan, repeat, todo: { action: "skip" } })
          continue
        }
        const decision =
          config.reuse && plan.condition === "baseline"
            ? findReusable(
                stored,
                config.round,
                plan.condition,
                wantedRun(config, deps, plan, repeat),
                invalid,
              )
            : undefined
        if (decision?.reuse !== undefined) {
          cells.push({ plan, repeat, todo: { action: "reuse", found: decision.reuse } })
          continue
        }
        if (decision !== undefined) yield* deps.log(`${runId}: runs again, ${decision.reason}`)
        cells.push({ plan, repeat, todo: { action: "run" } })
      }
    }
    if (config.preflight !== undefined)
      for (const plan of config.plans)
        if (cells.some((cell) => cell.plan === plan && cell.todo.action === "run"))
          yield* preflightCondition(config, deps, plan, config.preflight)
    // Installs and captures take turns: the first share a cache, the second measure the page.
    const turn = yield* Semaphore.make(1)
    const shared: RunnerDeps = {
      ...deps,
      prepare: (...input) => turn.withPermits(1)(deps.prepare(...input)),
      capture: (input) => turn.withPermits(1)(deps.capture(input)),
    }
    let stop: Stop | undefined
    yield* Effect.forEach(
      cells,
      ({ plan, repeat, todo }) =>
        Effect.gen(function* () {
          const runId = runIdOf(plan.condition, config.type, repeat)
          // A stop holds back the runs that have not started; the ones under way still finish.
          if (stop !== undefined) return
          if (todo.action === "skip") {
            skipped.push(runId)
            return
          }
          if (todo.action === "reuse") {
            yield* reuseCell(config, deps, todo.found)
            reused.push({ runId, from: todo.found.round })
            return
          }
          const result = yield* runCell(config, shared, plan, repeat)
          if (result.recorded) finished.push(runId)
          stop ??= result.stop
        }),
      { concurrency: config.parallel ?? 1, discard: true },
    )
    if (stop !== undefined) return { finished, skipped, reused, stopped: stop }
    // The round's telemetry is derived from its runs' own records, so it is written again each time
    // the round completes, and a failure to write it never fails the round.
    yield* writeRound(config.out, config.round).pipe(
      Effect.catch((error) => deps.log(`telemetry summary not written (${error.message})`)),
    )
    return { finished, skipped, reused, stopped: undefined }
  })
