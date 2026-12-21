/**
 * The history metrics command line (docs/maintain/history-metrics.md). `collect` reads GitHub over
 * the network, so `verify` never runs it; `render` and `candidates` read the committed baselines
 * only.
 *
 * Usage: bun scripts/history/main.ts collect --since <date> --cut <time> [--base dev] [--out
 * <folder>] bun scripts/history/main.ts render [--dir <folder>] [--check] bun
 * scripts/history/main.ts candidates [--file <baseline>] [--kind revert|missed-bug]
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { join, relative, resolve } from "node:path"
import { parseArgs } from "node:util"

import { $ } from "bun"
import { Console, Effect } from "effect"

import { candidatesOf, renderCandidates } from "./candidates.ts"
import { collect, realGh, toSeconds } from "./collect.ts"
import { BaselineExists, HistoryFile, HistoryUsage } from "./errors.ts"
import { README_FILE, renderReadme } from "./render.ts"
import { decodeBaseline, encodeBaseline } from "./schema.ts"

/** The repository root this file sits two folders below. */
export const REPOSITORY_ROOT = resolve(import.meta.dir, "..", "..")
/** Where the baselines and their generated overview are committed. */
export const HISTORY_DIRECTORY = join(REPOSITORY_ROOT, "benchmark", "history")

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new HistoryFile({ path, cause }) })

/** The baseline files of a folder, `baseline-<date>.json`, by name. */
export const baselineFiles = (directory: string) =>
  io(directory, async () =>
    (await readdir(directory))
      .filter((name) => /^baseline-.+\.json$/.test(name))
      .toSorted()
      .map((name) => join(directory, name)),
  )

/** Reads and decodes one baseline file. */
export const readBaseline = (path: string) =>
  io(path, () => readFile(path, "utf8")).pipe(Effect.flatMap((text) => decodeBaseline(path, text)))

/** Every baseline of a folder, decoded, with the file name (no extension) each section is named by. */
export const readBaselines = (directory: string) =>
  baselineFiles(directory).pipe(
    Effect.flatMap((files) =>
      Effect.forEach(files, (file) =>
        readBaseline(file).pipe(
          Effect.map((baseline) => ({
            name: file.slice(directory.length + 1).replace(/\.json$/, ""),
            baseline,
          })),
        ),
      ),
    ),
  )

const usage = (detail: string) => new HistoryUsage({ detail })

/** Runs `parseArgs`, which throws on an unknown flag, as a usage error. */
const parse = <A>(run: () => A) =>
  Effect.try({
    try: run,
    catch: (cause) => usage(cause instanceof Error ? cause.message : String(cause)),
  })

const required = (name: string, text: string | undefined): Effect.Effect<string, HistoryUsage> =>
  text === undefined || text === ""
    ? Effect.fail(usage(`--${name} is required`))
    : Effect.succeed(text)

const timeOf = (name: string, text: string): Effect.Effect<string, HistoryUsage> =>
  Number.isNaN(Date.parse(text))
    ? Effect.fail(usage(`--${name} is not a date or a time: ${text}`))
    : Effect.succeed(toSeconds(text))

/** `owner/name` of the `origin` remote of a work tree. */
const originRepo = (repository: string) =>
  io(repository, async () =>
    (await $`git -C ${repository} remote get-url origin`.quiet().text()).trim(),
  ).pipe(
    Effect.flatMap((url) => {
      const found = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(url)
      return found?.[1] === undefined
        ? Effect.fail(usage(`--repo is required: origin is not a GitHub remote (${url})`))
        : Effect.succeed(found[1])
    }),
  )

const collectCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* parse(() =>
      parseArgs({
        args: [...argv],
        options: {
          since: { type: "string" },
          cut: { type: "string" },
          base: { type: "string", default: "dev" },
          out: { type: "string", default: HISTORY_DIRECTORY },
          repo: { type: "string" },
          repository: { type: "string", default: REPOSITORY_ROOT },
          "base-ref": { type: "string" },
          "state-ref": { type: "string", default: "origin/holyagent/state" },
        },
        strict: true,
      }),
    )
    const since = yield* required("since", values.since).pipe(
      Effect.flatMap((text) => timeOf("since", text)),
    )
    const cut = yield* required("cut", values.cut).pipe(
      Effect.flatMap((text) => timeOf("cut", text)),
    )
    const repo = values.repo ?? (yield* originRepo(values.repository))
    const now = new Date()
    const path = join(values.out, `baseline-${now.toISOString().slice(0, 10)}.json`)
    if (yield* io(path, () => Bun.file(path).exists())) return yield* new BaselineExists({ path })
    const baseline = yield* collect(
      {
        repo,
        repository: values.repository,
        since,
        base: values.base,
        cut,
        baseRef: values["base-ref"] ?? `origin/${values.base}`,
        stateRef: values["state-ref"],
        now,
      },
      realGh,
    )
    const text = encodeBaseline(baseline)
    yield* decodeBaseline("the collected baseline", text)
    yield* io(path, async () => {
      await mkdir(values.out, { recursive: true })
      await writeFile(path, text)
    })
    yield* Console.log(
      `wrote ${relative(REPOSITORY_ROOT, path)}: ${baseline.rows.length} pull requests into ${values.base} since ${since}`,
    )
    return 0
  })

const renderCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* parse(() =>
      parseArgs({
        args: [...argv],
        options: {
          dir: { type: "string", default: HISTORY_DIRECTORY },
          check: { type: "boolean" },
        },
        strict: true,
      }),
    )
    const path = join(values.dir, README_FILE)
    const text = renderReadme(yield* readBaselines(values.dir))
    if (values.check === true) {
      const current = yield* io(path, () => readFile(path, "utf8"))
      if (current === text) return 0
      yield* Console.error(`${path} is out of date: run mise run history:render`)
      return 1
    }
    yield* io(path, () => writeFile(path, text))
    yield* Console.log(`wrote ${relative(REPOSITORY_ROOT, path)}`)
    return 0
  })

const candidatesCommand = (argv: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { values } = yield* parse(() =>
      parseArgs({
        args: [...argv],
        options: {
          file: { type: "string" },
          dir: { type: "string", default: HISTORY_DIRECTORY },
          kind: { type: "string", default: "all" },
        },
        strict: true,
      }),
    )
    if (values.kind !== "all" && values.kind !== "revert" && values.kind !== "missed-bug")
      return yield* usage("--kind is revert or missed-bug, or omitted for both")
    const file = values.file ?? (yield* baselineFiles(values.dir)).at(-1)
    if (file === undefined) return yield* usage(`no baseline-*.json in ${values.dir}`)
    const baseline = yield* readBaseline(file)
    yield* Console.log(renderCandidates(candidatesOf(baseline), values.kind).trimEnd())
    return 0
  })

const main = Effect.gen(function* () {
  const [command, ...rest] = Bun.argv.slice(2)
  switch (command) {
    case "collect":
      return yield* collectCommand(rest)
    case "render":
      return yield* renderCommand(rest)
    case "candidates":
      return yield* candidatesCommand(rest)
    default:
      return yield* usage(
        "usage: main.ts collect --since <date> --cut <time> | render [--check] | candidates (see docs/maintain/history-metrics.md)",
      )
  }
}).pipe(Effect.catch((error) => Console.error(`error: ${error.message}`).pipe(Effect.as(1))))

if (import.meta.main) process.exitCode = await Effect.runPromise(main)
