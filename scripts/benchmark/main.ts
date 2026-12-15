/**
 * The frontend benchmark's command line (docs/benchmark.md). Never run by `verify`: a round starts
 * real Claude Code sessions on the maintainer's login.
 *
 * Usage: bun scripts/benchmark/main.ts run --round <id> --holyagent <git ref> --model <model>
 * --effort <level> [options] bun scripts/benchmark/main.ts capture <run folder> bun
 * scripts/benchmark/main.ts view [--out <folder>] [--port <port>] bun scripts/benchmark/main.ts
 * export (--round <id> | --all) [--out <scratch folder>] [--to <folder>] bun
 * scripts/benchmark/main.ts publish (--round <id> | --all) [--out <folder>] [--account <id>]
 */
import { appendFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

import { Console, Effect, Schema } from "effect"

import {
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
import { readCredentials } from "./cloudflare.ts"
import { baselineSetup, holyagentSetup, toolchainDirectories } from "./conditions.ts"
import { BenchmarkUsage } from "./errors.ts"
import {
  DEFAULT_BUDGET_BYTES,
  defaultExportDeps,
  type ExportedRun,
  exportRound,
  exportRun,
} from "./export.ts"
import { claudeHarness } from "./harness.ts"
import { DEFAULT_NAME, publish } from "./publish.ts"
import { DEFAULT_MAX_WAIT_MINUTES, DEFAULT_TIMEOUT_MINUTES, runRound } from "./runner.ts"
import type { ConditionPlan, RoundConfig } from "./runner.ts"
import { EFFORTS } from "./schema.ts"
import { ensureDirectory, listRuns, readManifest, WORKSPACE_DIR, writeCapture } from "./store.ts"
import { startViewer } from "./viewer.ts"
import { prepareWorkspace } from "./workspace.ts"

const DEFAULT_OUT = join(homedir(), "holyagent-benchmark")

/** The folder of the repository that holds every round's committed results. */
const DEFAULT_ROUNDS = join(REPOSITORY_ROOT, "benchmark", "rounds")
const ROUND_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const CLOUDFLARE_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/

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
  repo: { type: "string", default: REPOSITORY_ROOT },
  rounds: { type: "string", default: DEFAULT_ROUNDS },
  "no-export": { type: "boolean", default: false },
} as const

const mebibytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MiB`

const exportLine = (exported: ExportedRun) =>
  `${exported.round}/${exported.runId}: exported ${mebibytes(exported.bytes)} (captures ${mebibytes(exported.parts.captures)}, site ${mebibytes(exported.parts.site)}, source ${mebibytes(exported.parts.source)}; ${exported.converted} screenshots as WebP${exported.keptPng.length === 0 ? "" : `, ${exported.keptPng.length} kept as PNG`}${exported.videoReencoded ? ", video re-encoded" : ""})`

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
    }
    const logFile = join(out, round, "round.log")
    const log = (line: string) =>
      Effect.gen(function* () {
        const text = `${new Date().toISOString()} ${line}`
        yield* Console.log(text)
        yield* Effect.promise(() => appendFile(logFile, `${text}\n`)).pipe(Effect.ignore)
      })
    yield* ensureDirectory(join(out, round))
    const rounds = resolve(values.rounds)
    const outcome = yield* runRound(config, {
      harness,
      prepare: prepareWorkspace,
      capture: (input) => captureRun(input),
      ...(values["no-export"]
        ? {}
        : {
            exportRun: (input: { readonly round: string; readonly runId: string }) =>
              exportRun(out, rounds, input.round, input.runId, {
                budgetBytes: DEFAULT_BUDGET_BYTES,
                deps: defaultExportDeps,
              }).pipe(Effect.flatMap((exported) => log(exportLine(exported)))),
          }),
      sleep: (ms) => Effect.sleep(ms),
      now: () => new Date(),
      log,
    })
    yield* Console.log(
      `finished: ${outcome.finished.join(", ") || "none"}; already done: ${outcome.skipped.join(", ") || "none"}`,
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

/** The one round `--round` names, or undefined for `--all`; exactly one of the two is required. */
const roundSelection = (round: string | undefined, all: boolean | undefined) =>
  Effect.gen(function* () {
    if (all === true) {
      if (round !== undefined) return yield* usage("--round and --all exclude each other")
      return undefined
    }
    if (round === undefined || round === "")
      return yield* usage("--round <id> (or --all) is required")
    if (!ROUND_NAME.test(round))
      return yield* usage("--round is a short name of letters, digits, '.', '_' and '-'")
    return round
  })

const exportCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: {
            round: { type: "string" },
            all: { type: "boolean", default: false },
            out: { type: "string", default: DEFAULT_OUT },
            to: { type: "string", default: DEFAULT_ROUNDS },
            "budget-mb": { type: "string", default: String(DEFAULT_BUDGET_BYTES / 1024 / 1024) },
          },
          strict: true,
        }),
      catch: (cause) => usage(String(cause)),
    })
    const selected = yield* roundSelection(values.round, values.all)
    const budgetMb = yield* integer("budget-mb", values["budget-mb"], 1)
    const out = resolve(values.out)
    const to = resolve(values.to)
    const rounds =
      selected === undefined
        ? [...new Set((yield* listRuns(out)).map((found) => found.round))].toSorted((left, right) =>
            left.localeCompare(right),
          )
        : [selected]
    if (rounds.length === 0) return yield* usage(`no round under ${out}`)
    for (const round of rounds)
      for (const exported of yield* exportRound(out, to, round, {
        budgetBytes: budgetMb * 1024 * 1024,
        deps: defaultExportDeps,
      }))
        yield* Console.log(exportLine(exported))
    return 0
  })

const publishCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* Effect.try({
      try: () =>
        parseArgs({
          args: [...argv],
          options: {
            round: { type: "string" },
            all: { type: "boolean", default: false },
            out: { type: "string", default: DEFAULT_ROUNDS },
            account: { type: "string" },
            script: { type: "string", default: DEFAULT_NAME },
            bucket: { type: "string", default: DEFAULT_NAME },
            database: { type: "string", default: DEFAULT_NAME },
          },
          strict: true,
        }),
      catch: (cause) => usage(String(cause)),
    })
    const selected = yield* roundSelection(values.round, values.all)
    for (const name of ["script", "bucket", "database"] as const)
      if (!CLOUDFLARE_NAME.test(values[name]))
        return yield* usage(`--${name} is lowercase letters, digits and '-'`)
    const credentials = yield* readCredentials(Bun.env, values.account)
    const result = yield* publish({
      out: resolve(values.out),
      round: selected,
      credentials,
      script: values.script,
      bucket: values.bucket,
      database: values.database,
      fetch: (url, init) => fetch(url, init),
    })
    for (const skipped of result.skipped) yield* Console.error(`skipped ${skipped}`)
    yield* Console.log(
      `published ${result.rounds.length} round(s): ${result.objects} objects, ${result.statements} index statements`,
    )
    yield* Console.log(`Worker: ${result.url}`)
    for (const published of result.rounds)
      yield* Console.log(`${published.round}: ${published.url}`)
    return 0
  })

const main = Effect.gen(function* () {
  const [command, ...rest] = Bun.argv.slice(2)
  switch (command) {
    case "run":
      return yield* run(rest)
    case "capture":
      return yield* capture(rest)
    case "view":
      return yield* view(rest)
    case "export":
      return yield* exportCommand(rest)
    case "publish":
      return yield* publishCommand(rest)
    default:
      return yield* usage(
        "usage: main.ts run | capture <run folder> | view | export | publish (see docs/benchmark.md)",
      )
  }
}).pipe(Effect.catch((error) => Console.error(`error: ${error.message}`).pipe(Effect.as(1))))

if (import.meta.main) process.exitCode = await Effect.runPromise(main)
