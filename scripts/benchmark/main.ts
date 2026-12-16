/**
 * The frontend benchmark's command line (docs/benchmark.md). Never run by `verify`: a round starts
 * real Claude Code sessions on the maintainer's login.
 *
 * Usage: bun scripts/benchmark/main.ts run --round <id> --holyagent <git ref> --model <model>
 * --effort <level> [options] bun scripts/benchmark/main.ts capture <run folder> bun
 * scripts/benchmark/main.ts telemetry --round <id> [--out <folder>] bun scripts/benchmark/main.ts
 * export --round <id> [--out <folder>] [--to <folder>] bun scripts/benchmark/main.ts view [--out
 * <folder>] [--port <port>]
 */
import { appendFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

import { Console, Effect, Schema } from "effect"

import {
  buildIdentity,
  ensureFrontendDesign,
  ensureHolyAgent,
  frontendDesignAt,
  loadPrompt,
  loadStarter,
  PROMPT_VERSION,
  REPOSITORY_ROOT,
  STARTER_VERSION,
} from "./assets.ts"
import { captureRun } from "./capture.ts"
import { baselineSetup, holyagentSetup, toolchainDirectories } from "./conditions.ts"
import { BenchmarkUsage } from "./errors.ts"
import { exportRound } from "./export.ts"
import { claudeHarness } from "./harness.ts"
import { DEFAULT_PREFLIGHT_MODEL } from "./preflight.ts"
import { DEFAULT_MAX_WAIT_MINUTES, DEFAULT_TIMEOUT_MINUTES, runRound } from "./runner.ts"
import type { ConditionPlan, RoundConfig } from "./runner.ts"
import { EFFORTS } from "./schema.ts"
import {
  ensureDirectory,
  readManifest,
  ROUND_TELEMETRY_FILE,
  WORKSPACE_DIR,
  writeCapture,
} from "./store.ts"
import { writeRound } from "./telemetry.ts"
import { startViewer } from "./viewer.ts"
import { prepareWorkspace } from "./workspace.ts"

const DEFAULT_OUT = join(homedir(), "holyagent-benchmark")
const ROUND_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

const usage = (detail: string) => new BenchmarkUsage({ detail })

const flag = (name: string, value: string | undefined) =>
  value === undefined || value === ""
    ? Effect.fail(usage(`--${name} is required`))
    : Effect.succeed(value)

const integer = (name: string, value: string, minimum: number) =>
  Number.isInteger(Number(value)) && Number(value) >= minimum
    ? Effect.succeed(Number(value))
    : Effect.fail(usage(`--${name} must be a whole number of at least ${minimum}`))

/** The options of the `run` command, with their defaults. */
export const RUN_OPTIONS = {
  round: { type: "string" },
  holyagent: { type: "string" },
  model: { type: "string" },
  effort: { type: "string" },
  repeats: { type: "string", default: "1" },
  out: { type: "string", default: DEFAULT_OUT },
  "frontend-design": { type: "string" },
  "timeout-minutes": { type: "string", default: String(DEFAULT_TIMEOUT_MINUTES) },
  "max-wait-minutes": { type: "string", default: String(DEFAULT_MAX_WAIT_MINUTES) },
  claude: { type: "string", default: "claude" },
  "no-reuse": { type: "boolean", default: false },
  "skip-preflight": { type: "boolean", default: false },
  "preflight-model": { type: "string", default: DEFAULT_PREFLIGHT_MODEL },
  repo: { type: "string", default: REPOSITORY_ROOT },
} as const

const run = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () => parseArgs({ args: [...argv], options: RUN_OPTIONS, strict: true }),
      catch: (cause) => usage(String(cause)),
    })
    const round = yield* flag("round", values.round)
    if (!ROUND_NAME.test(round))
      return yield* usage("--round is a short name of letters, digits, '.', '_' and '-'")
    const ref = yield* flag("holyagent", values.holyagent)
    const model = yield* flag("model", values.model)
    const effort = yield* Schema.decodeUnknownEffect(Schema.Literals(EFFORTS))(
      yield* flag("effort", values.effort),
    ).pipe(Effect.mapError(() => usage(`--effort is one of ${EFFORTS.join(", ")}`)))
    const repeats = yield* integer("repeats", values.repeats, 1)
    const minutes = yield* integer("timeout-minutes", values["timeout-minutes"], 1)
    const maxWaitMinutes = yield* integer("max-wait-minutes", values["max-wait-minutes"], 0)
    const out = resolve(values.out)
    const assets = join(out, "assets")

    const prompt = yield* loadPrompt(PROMPT_VERSION)
    const starter = yield* loadStarter(STARTER_VERSION)
    const holyagent = yield* ensureHolyAgent(resolve(values.repo), ref, assets)
    const frontendDesign =
      values["frontend-design"] === undefined
        ? yield* ensureFrontendDesign(assets)
        : yield* frontendDesignAt(resolve(values["frontend-design"]))
    const harness = claudeHarness(values.claude)
    const harnessVersion = yield* harness.version

    const plans: ReadonlyArray<ConditionPlan> = [
      {
        condition: "holyagent",
        holyagent: { version: holyagent.version, commit: holyagent.commit },
        setup: holyagentSetup(holyagent.pluginDir),
        build: buildIdentity(holyagent),
        frontendDesignHash: undefined,
      },
      {
        condition: "baseline",
        holyagent: "none",
        setup: baselineSetup(frontendDesign.dir),
        frontendDesignHash: frontendDesign.hash,
      },
    ]
    const config: RoundConfig = {
      round,
      type: "web",
      model,
      effort,
      repeats,
      out,
      plans,
      prompt,
      starter,
      harnessVersion,
      timeoutMs: minutes * 60_000,
      toolchainDirs: toolchainDirectories(),
      backoff: { maxAttempts: 6, baseMs: 60_000, maxMs: 30 * 60_000 },
      maxWaitMs: maxWaitMinutes * 60_000,
      reuse: !values["no-reuse"],
      preflight: values["skip-preflight"]
        ? undefined
        : { model: values["preflight-model"], platform: process.platform, which: Bun.which },
    }
    const logFile = join(out, round, "round.log")
    const log = (line: string) =>
      Effect.gen(function* () {
        const text = `${new Date().toISOString()} ${line}`
        yield* Console.log(text)
        yield* Effect.promise(() => appendFile(logFile, `${text}\n`)).pipe(Effect.ignore)
      })
    yield* ensureDirectory(join(out, round))
    const outcome = yield* runRound(config, {
      harness,
      prepare: prepareWorkspace,
      capture: (input) => captureRun(input),
      sleep: (ms) => Effect.sleep(ms),
      now: () => new Date(),
      log,
    })
    yield* Console.log(
      `finished: ${outcome.finished.join(", ") || "none"}; reused: ${outcome.reused.map((run) => `${run.runId} from ${run.from}`).join(", ") || "none"}; already done: ${outcome.skipped.join(", ") || "none"}`,
    )
    if (outcome.stopped !== undefined) {
      yield* Console.error(
        `stopped at ${outcome.stopped.runId}: ${outcome.stopped.reason}${outcome.stopped.resetsAt === undefined ? "" : `, resets ${outcome.stopped.resetsAt}`}: ${outcome.stopped.detail}\nRun the same command again to continue the round.`,
      )
      return 2
    }
    return 0
  })

const capture = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const [directory] = argv
    if (directory === undefined) return yield* usage("capture needs a run folder")
    const dir = resolve(directory)
    const manifest = yield* readManifest(dir)
    const report = yield* captureRun({
      runId: manifest.runId,
      runDirectory: dir,
      workspace: join(dir, WORKSPACE_DIR),
    })
    yield* writeCapture(dir, report)
    yield* Console.log(`captured ${manifest.runId}`)
    return 0
  })

const exportCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: {
            round: { type: "string" },
            out: { type: "string", default: DEFAULT_OUT },
            to: { type: "string", default: join(REPOSITORY_ROOT, "benchmark", "rounds") },
          },
          strict: true,
        }),
      catch: (cause) => usage(String(cause)),
    })
    const round = yield* flag("round", values.round)
    const folders = yield* exportRound(resolve(values.out), round, resolve(values.to))
    yield* Console.log(`exported ${folders.length} runs of ${round} to ${resolve(values.to)}`)
    return 0
  })

const telemetry = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: { round: { type: "string" }, out: { type: "string", default: DEFAULT_OUT } },
          strict: true,
        }),
      catch: (cause) => usage(String(cause)),
    })
    const round = yield* flag("round", values.round)
    const written = yield* writeRound(resolve(values.out), round)
    yield* Console.log(
      written === undefined
        ? `${round} has no finished runs under ${resolve(values.out)}`
        : `wrote ${join(resolve(values.out), round, ROUND_TELEMETRY_FILE)}`,
    )
    return 0
  })

const view = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: {
            out: { type: "string", default: DEFAULT_OUT },
            port: { type: "string", default: "4173" },
          },
          strict: true,
        }),
      catch: (cause) => usage(String(cause)),
    })
    const port = yield* integer("port", values.port, 0)
    const server = yield* startViewer(resolve(values.out), port)
    yield* Console.log(
      `viewing ${resolve(values.out)} at http://127.0.0.1:${server.port}/ (Ctrl-C stops)`,
    )
    return yield* Effect.never
  })

const main = Effect.gen(function* () {
  const [command, ...rest] = Bun.argv.slice(2)
  switch (command) {
    case "run":
      return yield* run(rest)
    case "capture":
      return yield* capture(rest)
    case "telemetry":
      return yield* telemetry(rest)
    case "export":
      return yield* exportCommand(rest)
    case "view":
      return yield* view(rest)
    default:
      return yield* usage(
        "usage: main.ts run | capture <run folder> | telemetry | export | view (see docs/benchmark.md)",
      )
  }
}).pipe(Effect.catch((error) => Console.error(`error: ${error.message}`).pipe(Effect.as(1))))

if (import.meta.main) process.exitCode = await Effect.runPromise(main)
