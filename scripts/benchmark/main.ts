/**
 * The frontend benchmark's command line (docs/maintain/benchmark.md). Never run by `verify`: a
 * round starts real Claude Code sessions on the maintainer's login.
 *
 * Usage: bun scripts/benchmark/main.ts run --round <id> --holyagent <git ref> --model <model>
 * --effort <level> [--type <web|tui>] [options] bun scripts/benchmark/main.ts capture <run folder>
 * bun scripts/benchmark/main.ts telemetry --round <id> [--out <folder>] bun
 * scripts/benchmark/main.ts export --round <id> [--out <folder>] [--to <folder>] [--light] bun
 * scripts/benchmark/main.ts view [--out <folder>] [--port <port>] bun scripts/benchmark/main.ts
 * status --round <id> [--out <folder>] bun scripts/benchmark/main.ts briefs --version <visions-vN>
 * --model <model> --effort <level> [--out <folder>] bun scripts/benchmark/main.ts prompt --type
 * <type> [--judge] bun scripts/benchmark/main.ts judge-kit --round <id> [--out <folder>] bun
 * scripts/benchmark/main.ts report --round <id> [--out <folder>] bun scripts/benchmark/main.ts
 * agreement --round <id> [--rounds <folder>] bun scripts/benchmark/main.ts repeats --round <id>
 * [--out <folder>]
 */
import { appendFile, readFile, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

import { $ } from "bun"
import { Console, Effect, Schema } from "effect"

import { liveHost } from "../../packages/runtime/src/pi/browser-launch.ts"
import { agreementCommand } from "./agreement.ts"
import {
  buildIdentity,
  ensureFrontendDesign,
  ensureHolyAgent,
  frontendDesignAt,
  headCommit,
  loadStarter,
  REPOSITORY_ROOT,
} from "./assets.ts"
import {
  BRIEFS_DIRECTORY,
  generateBriefs,
  loadBriefSet,
  loadComposedPrompt,
  PINS_FILE,
  requirePublished,
} from "./briefs.ts"
import { compareCommand, describeRepeat, readRound, repeatAdvice } from "./compare.ts"
import {
  baselineSetup,
  holyagentSetup,
  holyagentSonnetSetup,
  toolchainDirectories,
} from "./conditions.ts"
import { BenchmarkUsage } from "./errors.ts"
import { exportRound } from "./export.ts"
import { claudeHarness } from "./harness.ts"
import { chromiumFor, composeJudgeReport, liveKitHost, runJudgeKit } from "./judge-kit.ts"
import { refreshPlanValue } from "./plan-value.ts"
import { DEFAULT_PREFLIGHT_MODEL } from "./preflight.ts"
import { probeRender } from "./render.ts"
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
import { captureFor } from "./types/captures.ts"
import { DEFAULT_TYPE, isTypeId, TYPES, typeSpec } from "./types/registry.ts"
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
  type: { type: "string", default: DEFAULT_TYPE },
  repeats: { type: "string", default: "1" },
  parallel: { type: "string", default: "2" },
  out: { type: "string", default: DEFAULT_OUT },
  "frontend-design": { type: "string" },
  "timeout-minutes": { type: "string", default: String(DEFAULT_TIMEOUT_MINUTES) },
  "max-wait-minutes": { type: "string", default: String(DEFAULT_MAX_WAIT_MINUTES) },
  claude: { type: "string", default: "claude" },
  "no-reuse": { type: "boolean", default: false },
  "sonnet-builders": { type: "boolean", default: false },
  "skip-preflight": { type: "boolean", default: false },
  "preflight-model": { type: "string", default: DEFAULT_PREFLIGHT_MODEL },
  repo: { type: "string", default: REPOSITORY_ROOT },
  detach: { type: "boolean", default: false },
} as const

/** The file a detached round writes its runner's process id to, in the round's folder. */
export const RUNNER_PID_FILE = "runner.pid"

/** The file a detached round's runner writes its own output to, in the round's folder. */
export const RUNNER_OUTPUT_FILE = "runner.out"

/**
 * The arguments of the round a detached `run` starts: the same ones, without `--detach`, so the
 * child runs the round in the foreground of its own process group.
 */
export const detachedArguments = (argv: ReadonlyArray<string>) =>
  argv.filter((argument) => argument !== "--detach" && argument !== "--detach=true")

/**
 * Starts the same `run` in a process group of its own and returns at once, so the round outlives
 * the shell or tool call that started it (a cloud container's command limit stops a background
 * command after two hours, which a round passes). The child writes `round.log` as usual, its own
 * output to `runner.out` and its process id to `runner.pid`; `status --round <id>` reads them. A
 * round that dies anyway is resumed by running the same command again: finished runs are skipped.
 */
const detach = (argv: ReadonlyArray<string>, out: string, round: string) =>
  Effect.gen(function* () {
    const folder = join(out, round)
    yield* ensureDirectory(folder)
    const child = yield* Effect.try({
      try: () =>
        Bun.spawn({
          cmd: [process.execPath, Bun.main, "run", ...detachedArguments(argv)],
          cwd: process.cwd(),
          stdin: "ignore",
          stdout: Bun.file(join(folder, RUNNER_OUTPUT_FILE)),
          stderr: Bun.file(join(folder, RUNNER_OUTPUT_FILE)),
          detached: process.platform !== "win32",
        }),
      catch: (cause) => usage(`cannot start the detached round: ${String(cause)}`),
    })
    child.unref()
    yield* Effect.promise(() => writeFile(join(folder, RUNNER_PID_FILE), `${child.pid}\n`))
    yield* Console.log(
      `round ${round} runs detached as process ${child.pid}; log ${join(folder, "round.log")}; check it with: mise run benchmark -- status --round ${round}${out === DEFAULT_OUT ? "" : ` --out ${out}`}`,
    )
    return 0
  })

/**
 * Makes sure Playwright's video encoder for the installed Playwright is present, since capture
 * records a video of every run and a machine can have the browser without it (a cloud image built
 * for another Playwright version). `playwright install ffmpeg` downloads it once and does nothing
 * when it is there; a failure is logged and capture then reports the missing encoder itself.
 */
export const ensureVideoEncoder = (cwd: string = REPOSITORY_ROOT) =>
  Effect.promise(() =>
    $`bunx --no-install playwright install ffmpeg`.cwd(cwd).quiet().nothrow(),
  ).pipe(
    Effect.flatMap((result) =>
      result.exitCode === 0
        ? Effect.void
        : Console.error(
            `warning: could not install Playwright's ffmpeg (exit ${result.exitCode}); capture records no video without it: ${result.stderr.toString().trim()}`,
          ),
    ),
  )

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
    if (!isTypeId(values.type)) return yield* usage(`--type is one of ${TYPES.join(", ")}`)
    const spec = typeSpec(values.type)
    const repeats = yield* integer("repeats", values.repeats, 1)
    const parallel = yield* integer("parallel", values.parallel, 1)
    const minutes = yield* integer("timeout-minutes", values["timeout-minutes"], 1)
    const maxWaitMinutes = yield* integer("max-wait-minutes", values["max-wait-minutes"], 0)
    const out = resolve(values.out)
    if (values.detach) return yield* detach(argv, out, round)
    const assets = join(out, "assets")

    // Both conditions are given this text, byte for byte, with the type's brief set composed in.
    yield* requirePublished(yield* loadBriefSet(spec.briefsVersion))
    const prompt = yield* loadComposedPrompt(spec.promptVersion, spec.briefsVersion)
    const starter = yield* loadStarter(spec.starterVersion)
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
        setup: holyagentSetup(holyagent.pluginDir, spec.holyagentSkill),
        build: buildIdentity(holyagent),
        frontendDesignHash: undefined,
      },
      // The Sonnet-builder condition runs with the HolyAgent build above: same plugin and commit,
      // every subagent on Sonnet. A round continued with the flag adds its runs.
      ...(values["sonnet-builders"]
        ? [
            {
              condition: "holyagent-sonnet",
              holyagent: { version: holyagent.version, commit: holyagent.commit },
              setup: holyagentSonnetSetup(holyagent.pluginDir, spec.holyagentSkill),
              build: buildIdentity(holyagent),
              frontendDesignHash: undefined,
            } satisfies ConditionPlan,
          ]
        : []),
      {
        condition: "baseline",
        holyagent: "none",
        setup: baselineSetup(frontendDesign.dir, spec.baselineSkill),
        frontendDesignHash: frontendDesign.hash,
      },
    ]
    const config: RoundConfig = {
      round,
      type: values.type,
      model,
      effort,
      repeats,
      parallel,
      out,
      plans,
      prompt,
      starter,
      harnessVersion,
      timeoutMs: minutes * 60_000,
      toolchainDirs: toolchainDirectories(),
      sandboxHosts: spec.sandboxHosts,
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
    yield* ensureVideoEncoder()
    const outcome = yield* runRound(config, {
      harness,
      prepare: prepareWorkspace,
      capture: captureFor(values.type),
      render: () => probeRender(process.env),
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

/** The options of the `briefs` command, with their defaults. */
export const BRIEFS_OPTIONS = {
  version: { type: "string" },
  model: { type: "string" },
  effort: { type: "string" },
  out: { type: "string", default: DEFAULT_OUT },
  claude: { type: "string", default: "claude" },
  "timeout-minutes": { type: "string", default: "30" },
} as const

/**
 * Writes a new brief set with a neutral session (no HolyAgent, no plugin, no user settings) and
 * pins it. This starts a model session on the maintainer's login, like a round.
 */
const briefsCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () => parseArgs({ args: [...argv], options: BRIEFS_OPTIONS, strict: true }),
      catch: (cause) => usage(String(cause)),
    })
    const version = yield* flag("version", values.version)
    const model = yield* flag("model", values.model)
    const effort = yield* Schema.decodeUnknownEffect(Schema.Literals(EFFORTS))(
      yield* flag("effort", values.effort),
    ).pipe(Effect.mapError(() => usage(`--effort is one of ${EFFORTS.join(", ")}`)))
    const minutes = yield* integer("timeout-minutes", values["timeout-minutes"], 1)
    const written = yield* generateBriefs(
      {
        version,
        model,
        effort,
        out: resolve(values.out),
        timeoutMs: minutes * 60_000,
        toolchainDirs: toolchainDirectories(),
      },
      { harness: claudeHarness(values.claude), now: () => new Date() },
    )
    yield* Console.log(
      `wrote ${written.file} (sha256 ${written.hash}) and pinned it in ${join(BRIEFS_DIRECTORY, PINS_FILE)}; the session is kept in ${written.sessionDirectory}. Commit both files; a type runs a set once its spec's briefsVersion names it.`,
    )
    return 0
  })

/**
 * Prints the prompt a round gives a type's sessions, or with `--judge` the judge's prompt, with the
 * type's brief set composed in, so the judge is given exactly the briefs the runs followed.
 */
const promptCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: {
            type: { type: "string", default: DEFAULT_TYPE },
            judge: { type: "boolean", default: false },
          },
          strict: true,
        }),
      catch: (cause) => usage(String(cause)),
    })
    if (!isTypeId(values.type)) return yield* usage(`--type is one of ${TYPES.join(", ")}`)
    const spec = typeSpec(values.type)
    const prompt = yield* loadComposedPrompt(
      values.judge ? spec.judgePromptVersion : spec.promptVersion,
      spec.briefsVersion,
    )
    yield* Console.log(prompt.text.trimEnd())
    return 0
  })

const capture = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const [directory] = argv
    if (directory === undefined) return yield* usage("capture needs a run folder")
    const dir = resolve(directory)
    const manifest = yield* readManifest(dir)
    yield* ensureVideoEncoder()
    const report = yield* captureFor(manifest.cell.type)({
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
            light: { type: "boolean", default: false },
          },
          strict: true,
        }),
      catch: (cause) => usage(String(cause)),
    })
    const round = yield* flag("round", values.round)
    const folders = yield* exportRound(resolve(values.out), round, resolve(values.to), values.light)
    yield* Console.log(`exported ${folders.length} runs of ${round} to ${resolve(values.to)}`)
    return 0
  })

/**
 * Serves the blinded sites of a round, writes the judge's prompt and the blinded materials of each
 * site, starts the isolated browser the judge drives them with, then prints the judge's environment
 * and waits for Ctrl-C or SIGTERM (docs/maintain/benchmark.md, "The judge's browser").
 */
const judgeKit = (argv: ReadonlyArray<string>) =>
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
    if (!ROUND_NAME.test(round))
      return yield* usage("--round is a short name of letters, digits, '.', '_' and '-'")
    return yield* runJudgeKit(liveKitHost(liveHost), {
      round,
      out: resolve(values.out),
      env: process.env,
      chromium: chromiumFor(process.env),
      commit: yield* headCommit(REPOSITORY_ROOT),
    })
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

/**
 * Composes a judged round's `judge/report.md` in the runner's output folder from its scores and the
 * judge's notes; a round of a type with no judge kit has no other step that does it.
 */
const reportCommand = (argv: ReadonlyArray<string>) =>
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
    if (!ROUND_NAME.test(round))
      return yield* usage("--round is a short name of letters, digits, '.', '_' and '-'")
    const path = yield* composeJudgeReport(join(resolve(values.out), round, "judge"))
    yield* Console.log(`report: ${path}`)
    return 0
  })

/** Whether a process id names a live process (signal 0 checks without sending anything). */
const alive = (pid: number) =>
  Effect.try(() => process.kill(pid, 0)).pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false),
  )

/** The text of a file, or "" when it cannot be read. */
const textOrEmpty = (path: string) =>
  Effect.tryPromise(() => readFile(path, "utf8")).pipe(Effect.orElseSucceed(() => ""))

const status = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: {
            round: { type: "string" },
            out: { type: "string", default: DEFAULT_OUT },
            lines: { type: "string", default: "15" },
          },
          strict: true,
        }),
      catch: (cause) => usage(String(cause)),
    })
    const round = yield* flag("round", values.round)
    const lines = yield* integer("lines", values.lines, 0)
    const folder = join(resolve(values.out), round)
    const pidText = (yield* textOrEmpty(join(folder, RUNNER_PID_FILE))).trim()
    const pid = Number(pidText)
    const running = Number.isInteger(pid) && pid > 0 && (yield* alive(pid))
    const state =
      pidText === ""
        ? "no detached runner recorded"
        : running
          ? `running (process ${pid})`
          : `not running (process ${pidText} ended)`
    const log = yield* textOrEmpty(join(folder, "round.log"))
    yield* Console.log(`${round}: ${state}`)
    if (lines > 0) yield* Console.log(log.trimEnd().split("\n").slice(-lines).join("\n"))
    return 0
  })

/**
 * Says whether a judged round needs a second run of each condition (the judged gap between two
 * conditions is under 50 points) and prints the command that runs it. It reads the round from the
 * runner's output folder, so it can run right after the judge's scores are written.
 */
const repeatsCommand = (argv: ReadonlyArray<string>) =>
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
    if (!ROUND_NAME.test(round))
      return yield* usage("--round is a short name of letters, digits, '.', '_' and '-'")
    const record = yield* readRound(resolve(values.out), round)
    const advice = repeatAdvice(record)
    yield* Console.log(
      advice === undefined
        ? `${round}: not judged yet or invalid, so the repeat rule has nothing to compare`
        : describeRepeat(advice),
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
    case "briefs":
      return yield* briefsCommand(rest)
    case "prompt":
      return yield* promptCommand(rest)
    case "capture":
      return yield* capture(rest)
    case "telemetry":
      return yield* telemetry(rest)
    case "export":
      return yield* exportCommand(rest)
    case "judge-kit":
      return yield* judgeKit(rest)
    case "report":
      return yield* reportCommand(rest)
    case "compare":
      return yield* compareCommand(rest)
    case "agreement":
      return yield* agreementCommand(rest)
    case "repeats":
      return yield* repeatsCommand(rest)
    case "plan-value":
      yield* Console.log((yield* refreshPlanValue).trimEnd())
      return 0
    case "view":
      return yield* view(rest)
    case "status":
      return yield* status(rest)
    default:
      return yield* usage(
        "usage: main.ts run [--detach] | status | briefs | prompt | capture <run folder> | telemetry | export | judge-kit | report --round <id> | compare | agreement --round <id> | repeats --round <id> | plan-value | view (see docs/maintain/benchmark.md)",
      )
  }
}).pipe(Effect.catch((error) => Console.error(`error: ${error.message}`).pipe(Effect.as(1))))

if (import.meta.main) process.exitCode = await Effect.runPromise(main)
