import { cp, mkdir } from "node:fs/promises"
import { basename, dirname, join, resolve } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { AblationFile, AblationUsage, RecordInvalid, RunFailed } from "./errors.ts"
import { exists, readText, writeNew } from "./fs.ts"
import { ARMS_FOLDER, KEY_FILE, RESULTS_DIRECTORY, verify } from "./register.ts"
import {
  decodeEvalOutput,
  decodeKey,
  decodeRegistration,
  encodeScores,
  type EvalOutput,
  type Registration,
  type ScoreRow,
} from "./schema.ts"

/** The file of an ablation's scores, in its results folder. */
export const SCORES_FILE = "scores.json"

/** The folder, inside the scratch folder, that keeps the eval tool's raw output, one file per label. */
export const RAW_FOLDER = "raw"

/** The folder, inside the scratch folder, where each label's plugin and cases are laid out to run. */
export const RUN_FOLDER = "run"

/** What the runner is asked to start: the command, the folder to run it in and extra environment. */
export interface Launch {
  readonly command: ReadonlyArray<string>
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
}

/** Starts one eval invocation and returns its exit code. */
export type Runner = (launch: Launch) => Effect.Effect<number, RunFailed>

/** The runner that starts `claude plugin eval`, a full agent session for every case and repeat. */
export const claudeRunner: Runner = (launch) =>
  Effect.tryPromise({
    try: async () =>
      (
        await $`${launch.command}`
          .cwd(launch.cwd)
          .env({ ...process.env, ...launch.env })
          .nothrow()
      ).exitCode,
    catch: (cause) =>
      new RunFailed({ detail: `cannot start ${launch.command[0]}: ${String(cause)}` }),
  })

/**
 * The eval command for one arm, modeled on `evals/run.sh`: the arm's folder is the plugin, its
 * `evals/` folder holds the registered cases, the tool adds no no-plugin arm of its own (the
 * ablation's `minimal` arm is that), and a score under the threshold is a result, not an exit code.
 * The cost ceiling, the repeats and the models are the registered ones.
 */
export const evalCommand = (
  registration: Registration,
  pluginFolder: string,
  rawPath: string,
): ReadonlyArray<string> => [
  "claude",
  "plugin",
  "eval",
  pluginFolder,
  "--eval-dir",
  "evals",
  "--ablation",
  "none",
  "--scaffold",
  "--trust-plugin",
  "--no-publish",
  "--concurrency",
  "2",
  "--threshold",
  "0",
  "--runs",
  String(registration.repeats),
  "--max-cost-usd",
  String(registration.maxCostUsd),
  "--json",
  rawPath,
  ...(registration.model === null ? [] : ["--model", registration.model]),
  ...(registration.judgeModel === null ? [] : ["--judge-model", registration.judgeModel]),
  "--allow-tools",
  "Bash",
  "Write",
  "Edit",
]

/**
 * The score rows of one label from the eval tool's output: one row per run, numbered by its order
 * within its case. A case the registration does not list, or a registered case with no run, is a
 * result that cannot be read, so it fails and the shape is looked at before any score is kept.
 */
export const rowsOf = (
  label: string,
  output: EvalOutput,
  caseNames: ReadonlyArray<string>,
): Effect.Effect<ReadonlyArray<ScoreRow>, RecordInvalid> =>
  Effect.gen(function* () {
    const rows: Array<ScoreRow> = []
    for (const entry of output.cases) {
      if (!caseNames.includes(entry.name))
        return yield* new RecordInvalid({
          path: `arm ${label}`,
          detail: `the eval output has the case ${entry.name}, which is not registered`,
        })
      for (const [index, run] of entry.runs.entries())
        rows.push({
          label,
          case: entry.name,
          repeat: index + 1,
          passed: run.passed ?? (run.score ?? 0) >= 1,
          score: run.score ?? null,
          costUsd: run.cost_usd ?? null,
          turns: run.turns ?? null,
        })
    }
    const missing = caseNames.find((name) => !rows.some((row) => row.case === name))
    if (missing !== undefined)
      return yield* new RecordInvalid({
        path: `arm ${label}`,
        detail: `the eval output has no run of the registered case ${missing}`,
      })
    return rows
  })

/** What `run` takes: where the registration and the built arms are, and how to start the tool. */
export interface RunOptions {
  readonly repository: string
  readonly registration: string
  /** The scratch folder `register` built the arms and kept the key in. */
  readonly scratch: string
  readonly runner?: Runner
  /** The folder a run's home and workspace go below; short, as `evals/run.sh` keeps it. */
  readonly tmpdir?: string
}

const copyInto = (from: string, to: string) =>
  Effect.tryPromise({
    try: async () => {
      await mkdir(dirname(to), { recursive: true })
      await cp(from, to, { recursive: true })
    },
    catch: (cause) => new AblationFile({ path: to, cause }),
  })

/**
 * Runs every arm of a registration and writes `results/scores.json`. It verifies the registration
 * first (against the arms in the scratch folder about to run), lays each arm out as a plugin with
 * the registered cases in its `evals/` folder under its label alone, runs the eval tool once per
 * arm in label order and keeps the raw output in the scratch folder, outside the repository, since
 * it can name the plugin. Only the labelled scores reach the results. It starts real agent sessions
 * on the maintainer's login, never from `verify`, and stops with nothing written when the tool
 * stops (exit 2 is its cost ceiling): the scores of a finished ablation are never rewritten.
 */
export const run = (options: RunOptions) =>
  Effect.gen(function* () {
    const { repository, scratch } = options
    const runner = options.runner ?? claudeRunner
    yield* verify({
      repository,
      registration: options.registration,
      armsDirectory: join(scratch, ARMS_FOLDER),
      keyPath: join(scratch, KEY_FILE),
    })
    const registrationFile = resolve(repository, options.registration)
    const registration = yield* decodeRegistration(
      options.registration,
      yield* readText(registrationFile),
    )
    const scoresPath = join(dirname(registrationFile), RESULTS_DIRECTORY, SCORES_FILE)
    if (yield* exists(scoresPath))
      return yield* new RunFailed({
        detail: `${scoresPath} exists: a finished ablation is never rerun`,
      })
    // The runner reads the key to place each arm under its label; opening it for a person waits for
    // the scores (`unseal`), and nothing the runner writes names an arm.
    const key = yield* decodeKey(KEY_FILE, yield* readText(join(scratch, KEY_FILE)))
    for (const entry of [...registration.cases.map((item) => item.path), registration.support.path])
      if (!entry.startsWith("evals/"))
        return yield* new AblationUsage({
          detail: `${entry} is not below evals/, where the eval tool looks`,
        })
    const names = registration.cases.map((entry) => basename(entry.path))
    const tmpdir = options.tmpdir ?? process.env.HOLYAGENT_EVAL_TMPDIR ?? join(repository, ".e")
    const rows: Array<ScoreRow> = []
    for (const { label, arm } of key.labels.toSorted((a, b) => (a.label < b.label ? -1 : 1))) {
      const folder = join(scratch, RUN_FOLDER, label)
      yield* copyInto(join(scratch, ARMS_FOLDER, arm), folder)
      for (const path of [
        ...registration.cases.map((entry) => entry.path),
        registration.support.path,
      ])
        yield* copyInto(join(repository, path), join(folder, path))
      const raw = join(scratch, RAW_FOLDER, `${label}.json`)
      yield* Effect.tryPromise({
        try: async () => {
          await mkdir(tmpdir, { recursive: true })
          await mkdir(dirname(raw), { recursive: true })
        },
        catch: (cause) => new AblationFile({ path: tmpdir, cause }),
      })
      const code = yield* runner({
        command: evalCommand(registration, folder, raw),
        cwd: folder,
        env: { TMPDIR: tmpdir },
      })
      if (code !== 0)
        return yield* new RunFailed({
          detail: `the eval tool stopped for arm ${label} with exit code ${code} (2 is its cost ceiling); nothing was kept as a result, and the raw output so far is in ${join(scratch, RAW_FOLDER)}`,
        })
      const output = yield* decodeEvalOutput(raw, yield* readText(raw))
      rows.push(...(yield* rowsOf(label, output, names)))
    }
    yield* writeNew(scoresPath, yield* encodeScores(scoresPath, { schemaVersion: 1, runs: rows }))
    return { scoresPath, runs: rows.length }
  })
