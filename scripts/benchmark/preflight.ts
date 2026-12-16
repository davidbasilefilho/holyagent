import { join } from "node:path"

import { Effect } from "effect"

import { isolationViolations, sessionExtras, sessionSettingsText } from "./conditions.ts"
import { PreflightFailed } from "./errors.ts"
import type { ConditionPlan, RoundConfig, RunnerDeps } from "./runner.ts"
import {
  CACHE_DIR,
  ensureDirectory,
  fileExists,
  readTextIfExists,
  removePath,
  SESSION_FILE,
  SETTINGS_FILE,
  WORKSPACE_DIR,
  writeText,
} from "./store.ts"

/** What the preflight needs besides the round: the small model it runs on and the machine it checks. */
export interface PreflightOptions {
  /** The model of the short session; a small one, since nothing in it is design work. */
  readonly model: string
  /** The platform the round runs on, as `process.platform` names it. */
  readonly platform: string
  /** Finds an executable on the PATH, as `Bun.which` does. */
  readonly which: (name: string) => string | null
}

/** The model of the preflight session by default: the smallest, since nothing in it is design work. */
export const DEFAULT_PREFLIGHT_MODEL = "haiku"

/** The most turns the preflight session may take, and how long it may run. */
export const PREFLIGHT_MAX_TURNS = 6
/** How long the preflight session may run before it is stopped. */
export const PREFLIGHT_TIMEOUT_MS = 5 * 60_000

/** The folder of a condition's preflight inside the round: `<out>/<round>/preflight/<condition>`. */
export const preflightDirectory = (config: RoundConfig, plan: ConditionPlan) =>
  join(config.out, config.round, "preflight", plan.condition)

/** Left in the preflight folder when it passed, so a round that stops and is called again skips it. */
export const PREFLIGHT_PASSED = "passed.txt"

/**
 * The prompt of the preflight session: three small steps that use what a round's sessions use, the
 * toolchain, the condition's plugin folder and the file tools, each leaving a file to check.
 */
export const preflightPrompt = (plan: ConditionPlan) =>
  [
    "This is a setup check, not a design task. Do only these three steps, then reply with the word done.",
    "1. With the Bash tool, run: bun --version > bun-version.txt",
    `2. With the Bash tool, run: ls ${plan.setup.pluginDirs.join(" ")} > plugin-listing.txt`,
    "3. With the Write tool, create the file preflight.txt containing exactly: ok",
  ].join("\n")

/** Problems of the machine that no session is needed to find. */
const machineProblems = (options: PreflightOptions) => [
  ...(options.platform === "win32"
    ? ["native Windows has no sandbox; run the round on macOS, Linux or WSL2"]
    : []),
  ...(options.platform === "linux"
    ? ["bwrap", "socat"].flatMap((name) =>
        options.which(name) === null
          ? [`${name} is not installed; the sandbox on Linux and WSL2 needs bubblewrap and socat`]
          : [],
      )
    : []),
  ...(options.which("bun") === null
    ? ["bun is not on the PATH, so the session's commands would not find it"]
    : []),
]

/**
 * Runs one short session of a condition in the same sandbox and with the same settings file as a
 * round's runs, and checks that what a run needs works: the session starts and loads its condition
 * alone, no tool call is denied, `bun` runs, the condition's plugin folder reads and the file tools
 * write. It fails with {@link PreflightFailed} naming each cause, before any run spends its
 * allowance on a round that could not be valid. A passed preflight leaves a marker, so a round
 * called again does not repeat it.
 */
export const preflightCondition = (
  config: RoundConfig,
  deps: RunnerDeps,
  plan: ConditionPlan,
  options: PreflightOptions,
) =>
  Effect.gen(function* () {
    const dir = preflightDirectory(config, plan)
    if (yield* fileExists(join(dir, PREFLIGHT_PASSED))) {
      yield* deps.log(`preflight ${plan.condition}: passed earlier in this round`)
      return
    }
    const fail = (problems: ReadonlyArray<string>) =>
      new PreflightFailed({ condition: plan.condition, problems })
    const machine = machineProblems(options)
    if (machine.length > 0) return yield* fail(machine)
    yield* removePath(dir)
    const workspace = join(dir, WORKSPACE_DIR)
    const cache = join(dir, CACHE_DIR)
    yield* ensureDirectory(workspace)
    yield* ensureDirectory(cache)
    const promptFile = join(dir, "prompt.md")
    const settingsFile = join(dir, SETTINGS_FILE)
    yield* writeText(promptFile, preflightPrompt(plan))
    yield* writeText(settingsFile, sessionSettingsText(cache, config.toolchainDirs, plan.setup))
    yield* deps.log(`preflight ${plan.condition}: one short session on ${options.model}`)
    const outcome = yield* deps.harness
      .run({
        cwd: workspace,
        promptFile,
        sessionLog: join(dir, SESSION_FILE),
        model: options.model,
        effort: undefined,
        setup: plan.setup,
        timeoutMs: PREFLIGHT_TIMEOUT_MS,
        settingsFile,
        env: sessionExtras(cache),
        maxTurns: PREFLIGHT_MAX_TURNS,
      })
      .pipe(Effect.mapError((error) => fail([`the session could not start: ${error.message}`])))
    if (outcome._tag !== "Finished")
      return yield* fail([
        outcome._tag === "PlanLimit"
          ? `the plan's usage limit is reached${outcome.resetsAt === undefined ? "" : ` (resets ${outcome.resetsAt})`}: ${outcome.detail}`
          : `the service is rate limited: ${outcome.detail}`,
      ])
    const problems: Array<string> = []
    if (outcome.status !== "completed")
      problems.push(
        `the session did not complete (${outcome.status}${outcome.detail === undefined ? "" : `: ${outcome.detail}`}); with the sandbox required, a machine that cannot sandbox ends here`,
      )
    problems.push(...isolationViolations(plan.condition, outcome.loaded))
    const denied = Object.entries(outcome.metrics.permissionDenials.byTool)
    if (denied.length > 0)
      problems.push(
        `tool calls were denied (${denied.map(([tool, count]) => `${tool} x${count}`).join(", ")}): the session settings do not allow what a run needs`,
      )
    const bun = yield* readTextIfExists(join(workspace, "bun-version.txt"))
    if (bun === undefined || !/^\d+\.\d+\.\d+/.test(bun.trim()))
      problems.push(
        "bun did not run inside the sandbox: its folder is not readable from commands, or it is not on the PATH",
      )
    const listing = yield* readTextIfExists(join(workspace, "plugin-listing.txt"))
    if (listing === undefined || listing.trim() === "")
      problems.push("the condition's plugin folder cannot be read from a sandboxed command")
    const written = yield* readTextIfExists(join(workspace, "preflight.txt"))
    if (written?.trim() !== "ok")
      problems.push("the Write tool did not create a file in the workspace")
    if (problems.length > 0) return yield* fail(problems)
    yield* writeText(join(dir, PREFLIGHT_PASSED), "passed\n")
    yield* deps.log(
      `preflight ${plan.condition}: passed, ${outcome.turns} turns, ${outcome.costUsd === null ? "cost not reported" : `$${outcome.costUsd.toFixed(2)}`}`,
    )
  })
