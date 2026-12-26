import { join } from "node:path"

import { Effect, Option, Schema } from "effect"

import { A11Y_OUTPUT, A11Y_PASSED, A11Y_SCRIPT, a11ySession, outputTail } from "./a11y.ts"
import { isolationViolations, sessionExtras, sessionSettingsText } from "./conditions.ts"
import { PreflightFailed } from "./errors.ts"
import type { ConditionPlan, RoundConfig, RunnerDeps } from "./runner.ts"
import {
  CACHE_DIR,
  ensureDirectory,
  fileExists,
  readTextIfExists,
  removePath,
  roundCacheDirectory,
  SESSION_FILE,
  SETTINGS_FILE,
  WORKSPACE_DIR,
  writeText,
} from "./store.ts"
import { clearSetupPosture, writeSetupPosture } from "./workspace.ts"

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

/** The most turns the preflight session may take: its four steps and the reply, with room to spare. */
export const PREFLIGHT_MAX_TURNS = 8

/** The turns the axe check's step adds to the allowance, for a starter that has it. */
const A11Y_EXTRA_TURNS = 2
/** How long the preflight session may run before it is stopped. */
export const PREFLIGHT_TIMEOUT_MS = 5 * 60_000

/** The folder of a condition's preflight inside the round: `<out>/<round>/preflight/<condition>`. */
export const preflightDirectory = (config: RoundConfig, plan: ConditionPlan) =>
  join(config.out, config.round, "preflight", plan.condition)

/** Left in the preflight folder when it passed, so a round that stops and is called again skips it. */
export const PREFLIGHT_PASSED = "passed.txt"

/**
 * The prompt of the preflight session: four small steps that use what a round's sessions use, the
 * toolchain, the condition's plugin folder, the file tools and the Skill tool. The first three
 * leave a file to check; the stream shows the fourth. With `a11y`, for a starter that has the axe
 * check, a fifth step runs it (build, browser and scan) and leaves its output to read.
 */
export const preflightPrompt = (plan: ConditionPlan, a11y = false) =>
  [
    `This is a setup check, not a design task. Do only these ${a11y ? "five" : "four"} steps, then reply with the word done.`,
    "1. With the Bash tool, run: bun --version > bun-version.txt",
    `2. With the Bash tool, run: ls ${plan.setup.pluginDirs.join(" ")} > plugin-listing.txt`,
    "3. With the Write tool, create the file preflight.txt containing exactly: ok",
    `4. With the Skill tool, load the skill ${plan.setup.skill}. Only load it; do not follow it.`,
    ...(a11y ? [`5. With the Bash tool, run: bun run ${A11Y_SCRIPT} > ${A11Y_OUTPUT} 2>&1`] : []),
  ].join("\n")

/** What the preflight reads in the session's stream, besides what the harness reports. */
export interface PreflightStream {
  /** HolyAgent's setup lines the session start added: setup incomplete, or questions still open. */
  readonly setupLines: ReadonlyArray<string>
  /** Each Skill call: the skill named, and the error it ended with, if it failed. */
  readonly skillCalls: ReadonlyArray<{ readonly skill: string; readonly error: string | undefined }>
}

const parseJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown))

const HookResponse = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.Literal("system"),
    subtype: Schema.Literal("hook_response"),
    hook_event: Schema.Literal("SessionStart"),
    output: Schema.String,
  }),
)

const Message = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.Literals(["assistant", "user"]),
    message: Schema.Struct({ content: Schema.Array(Schema.Unknown) }),
  }),
)

const SkillUse = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.Literal("tool_use"),
    id: Schema.String,
    name: Schema.Literal("Skill"),
    input: Schema.Struct({ skill: Schema.String }),
  }),
)

const ToolResult = Schema.decodeUnknownOption(
  Schema.Struct({
    type: Schema.Literal("tool_result"),
    tool_use_id: Schema.String,
    is_error: Schema.optionalKey(Schema.Boolean),
    content: Schema.optionalKey(Schema.Unknown),
  }),
)

/** The line HolyAgent's SessionStart hook adds while setup is not done, as far as its brackets. */
const SETUP_LINE = /holyagent: setup (?:is incomplete|has open questions) \([^)]*\)/g

/**
 * Reads the stream-json output of the preflight session for what only the stream shows: the setup
 * lines HolyAgent's SessionStart hook added (a set-up session has none), and the Skill calls with
 * how each ended. Lines that are not JSON or not one of these events are skipped, as the stream is
 * Claude Code's format.
 */
export const readPreflightStream = (text: string): PreflightStream => {
  const setupLines: Array<string> = []
  const uses = new Map<string, string>()
  const errors = new Map<string, string | undefined>()
  for (const line of text.split("\n")) {
    const event = Option.getOrUndefined(parseJson(line))
    if (event === undefined) continue
    const hook = Option.getOrUndefined(HookResponse(event))
    if (hook !== undefined) {
      setupLines.push(...(hook.output.match(SETUP_LINE) ?? []))
      continue
    }
    const message = Option.getOrUndefined(Message(event))
    for (const block of message?.message.content ?? []) {
      const use = Option.getOrUndefined(SkillUse(block))
      if (use !== undefined) uses.set(use.id, use.input.skill)
      const result = Option.getOrUndefined(ToolResult(block))
      if (result !== undefined)
        errors.set(
          result.tool_use_id,
          result.is_error === true
            ? typeof result.content === "string"
              ? result.content.slice(0, 200)
              : "failed"
            : undefined,
        )
    }
  }
  return {
    setupLines: [...new Set(setupLines)],
    skillCalls: [...uses].map(([id, skill]) => ({
      skill,
      error: errors.has(id) ? errors.get(id) : "it had no result",
    })),
  }
}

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
 * round's runs, and checks that what a run needs works: the session starts set up (no HolyAgent
 * setup line) and loads its condition alone, no tool call is denied, `bun` runs, the condition's
 * plugin folder reads, the file tools write and the Skill tool loads the condition's skill. For a
 * starter with the axe check (`bun run check:a11y`) the session also starts from an installed copy
 * of it and runs the check, which builds the app, starts the browser and scans it: it proves the
 * check runs in the sandbox before a session is told to rely on it. It fails with
 * {@link PreflightFailed} naming each cause, before any run spends its allowance on a round that
 * could not be valid. A passed preflight leaves a marker, so a round called again does not repeat
 * it.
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
    const a11y = yield* a11ySession(config.starter.dir, deps.browser)
    if (a11y.check) {
      // The runner's own install, as a run gets it: through the round's shared cache.
      const shared = roundCacheDirectory(config.out, config.round)
      yield* ensureDirectory(shared)
      yield* deps
        .prepare(config.starter.dir, workspace, shared)
        .pipe(
          Effect.mapError((error) => fail([`the starter could not be prepared: ${error.message}`])),
        )
    } else yield* ensureDirectory(workspace)
    yield* ensureDirectory(cache)
    const promptFile = join(dir, "prompt.md")
    const settingsFile = join(dir, SETTINGS_FILE)
    yield* writeText(promptFile, preflightPrompt(plan, a11y.check))
    yield* writeText(
      settingsFile,
      sessionSettingsText(
        cache,
        [...config.toolchainDirs, ...a11y.readable],
        plan.setup,
        config.sandboxHosts,
      ),
    )
    yield* writeSetupPosture(workspace, plan.setup)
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
        env: { ...sessionExtras(cache), ...a11y.env },
        maxTurns: PREFLIGHT_MAX_TURNS + (a11y.check ? A11Y_EXTRA_TURNS : 0),
      })
      .pipe(Effect.mapError((error) => fail([`the session could not start: ${error.message}`])))
    yield* clearSetupPosture(workspace, plan.setup)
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
    if (a11y.check) {
      const output = yield* readTextIfExists(join(workspace, A11Y_OUTPUT))
      if (output === undefined || !A11Y_PASSED.test(output))
        problems.push(
          `bun run ${A11Y_SCRIPT} did not pass inside the sandbox, so a session could not rely on it (${outputTail(output)}): the browser or the build is not reachable from a sandboxed command`,
        )
    }
    const stream = readPreflightStream((yield* readTextIfExists(join(dir, SESSION_FILE))) ?? "")
    if (stream.setupLines.length > 0)
      problems.push(
        `the session started with HolyAgent's setup not done (${stream.setupLines.join("; ")}): a session must start set up, as a person who installed the condition has it`,
      )
    const calls = stream.skillCalls.filter((call) => call.skill === plan.setup.skill)
    if (!calls.some((call) => call.error === undefined))
      problems.push(
        calls.length === 0
          ? `the Skill tool did not load ${plan.setup.skill}: the session made no such call`
          : `the Skill tool did not load ${plan.setup.skill}: ${calls.map((call) => call.error).join("; ")}`,
      )
    if (problems.length > 0) return yield* fail(problems)
    yield* writeText(join(dir, PREFLIGHT_PASSED), "passed\n")
    yield* deps.log(
      `preflight ${plan.condition}: passed, ${outcome.turns} turns, ${outcome.costUsd === null ? "cost not reported" : `$${outcome.costUsd.toFixed(2)}`}`,
    )
  })
