import { existsSync } from "node:fs"
import { appendFile } from "node:fs/promises"
import { join, posix } from "node:path"

import { $ } from "bun"
import { Console, Data, Effect, Schema } from "effect"

import { git, GitError, gitOut, resolve, type GitRepo } from "./git.ts"
import { settledChange, type Before } from "./settled-change.ts"
import { cachedTest, digestedTest, digestsOf, hasResults, partOf } from "./test-cache.ts"
import {
  buildGraph,
  GENERATED,
  GraphError,
  MODULE,
  push,
  quote,
  TEST_FILE,
  walk,
  type Graph,
} from "./test-graph.ts"

/** The step output file cannot be written, so a later step could not read the mode. */
export class OutputError extends Data.TaggedError("OutputError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** The command line arguments are not one of the commands. */
export class Usage extends Data.TaggedError("Usage")<{ readonly args: ReadonlyArray<string> }> {
  /** The description shown to the user. */
  override get message() {
    return `Expected "plan" or "run", each with an optional "--base <ref>", "--shard <i>/<n>" and "--reuse"; got ${this.args.join(" ") || "nothing"}`
  }
}

/**
 * The tests a change can affect, and the `mode` a run writes to its step output. `full` is the
 * whole suite for a reason that does not depend on anything failing (not a pull request run, a pull
 * request into main, a change the graph cannot judge). `fallback` is the whole suite too, but
 * chosen because something failed (an unreadable base, a Git error, a graph that cannot be built):
 * it writes a different mode, so nothing records such a run as validated. `impact` lists the test
 * files to run out of `total`.
 */
export type Selection =
  | { readonly mode: "full" | "fallback"; readonly reason: string }
  | {
      readonly mode: "impact"
      readonly reason: string
      readonly tests: ReadonlyArray<string>
      readonly total: number
    }

const full = (reason: string): Selection => ({ mode: "full", reason })
const fallback = (reason: string): Selection => ({ mode: "fallback", reason })

/**
 * The release branch: a pull request into it is the last gate before publication, so it runs it
 * all.
 */
const RELEASE_BRANCH = "main"

/**
 * `text` with every control character escaped. A line of a workflow log that starts with `::` is a
 * workflow command, and a file name from a pull request can hold a line break, so nothing that
 * carries one is printed as it is.
 */
export const printable = (text: string): string =>
  text.replace(
    /[\p{Cc}\u2028\u2029]/gu,
    (character) => `\\u${(character.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`,
  )

/**
 * The roots of what decides which tests run and how: the two runner scripts and the files they
 * read. A change to one of them, or to anything the runner scripts import (found in the graph, not
 * listed here), runs everything. The list of OS-sensitive tests is no part of it: a new line of it
 * runs the test it names.
 */
export const TEST_INFRASTRUCTURE: ReadonlyArray<string> = [
  "scripts/test-impact.ts",
  "scripts/test-os.ts",
  "scripts/test-timings.json",
  "vite.config.ts",
]

/** The list of the tests the macOS job runs. */
const OS_LIST = "scripts/os-sensitive-tests.txt"

/**
 * Whether a file sets up the tools themselves (a manifest, a lockfile, the configuration of the
 * compiler or of CI, any file at the root but a document), which every test runs on and none
 * names.
 */
const setsUp = (path: string): boolean =>
  !GENERATED.test(path) &&
  ((!path.includes("/") && !/\.md$|^LICENSE$/.test(path)) ||
    path.startsWith(".github/") ||
    /(?:^|\/)(?:package|tsconfig)\.json$/.test(path))

/**
 * The files that use a changed one, directly or through others, and the changed ones. The walk ends
 * at a test file: a module that names one by path reads its text, which only a change to that test
 * alters.
 */
const reaching = (graph: Graph, changed: ReadonlyArray<string>) => {
  const importers = new Map<string, string[]>()
  for (const [module, targets] of graph.edges)
    for (const target of targets) push(importers, target, module)
  return walk(importers, changed, (path) => TEST_FILE.test(path))
}

// Only the field this reads; the rest of the file is the business of Bun.
const Fields = Schema.Record(Schema.String, Schema.Unknown)
const Bunfig = Schema.StructWithRest(
  Schema.Struct({
    test: Schema.optionalKey(
      Schema.StructWithRest(
        Schema.Struct({ preload: Schema.optionalKey(Schema.Array(Schema.String)) }),
        [Fields],
      ),
    ),
  }),
  [Fields],
)
/** The files `bunfig.toml` names under `[test] preload`, which run before every test file. */
const preloaded = (root: string) =>
  Effect.tryPromise({
    try: async () => {
      const file = Bun.file(join(root, "bunfig.toml"))
      return (await file.exists()) ? await file.text() : ""
    },
    catch: () => new GraphError({ detail: "Cannot read bunfig.toml" }),
  }).pipe(
    Effect.flatMap((text) =>
      Effect.try({
        try: () => Bun.TOML.parse(text),
        catch: () => new GraphError({ detail: "Cannot parse bunfig.toml" }),
      }),
    ),
    Effect.flatMap((parsed) =>
      Schema.decodeUnknownEffect(Bunfig, { onExcessProperty: "error" })(parsed).pipe(
        Effect.mapError(() => new GraphError({ detail: "Cannot decode bunfig.toml" })),
      ),
    ),
    Effect.map(({ test }) => (test?.preload ?? []).map((file) => posix.normalize(file))),
  )

/** The first changed path `why` blames, as a reason, or undefined when it blames none. */
const blame = (changed: ReadonlyArray<string>, why: (path: string) => string | undefined) => {
  const blamed = changed.filter((path) => why(path) !== undefined)
  const [first] = blamed
  return first === undefined
    ? undefined
    : `${quote(first)}${blamed.length > 1 ? ` and ${blamed.length - 1} more` : ""} (${why(first)})`
}

/** What a pull request changes. */
export interface Change {
  /** The paths, relative to the repository. */
  readonly changed: ReadonlyArray<string>
  /** The text of a file before the change; undefined for one that is new. */
  readonly before: Before
}

/**
 * The tests a change can affect, or the whole suite when a test could depend on the change in a way
 * the graph does not see: a file that sets up the tools, and test infrastructure (the runner
 * scripts, their data, what they import and what `bunfig.toml` preloads). Two such changes are
 * judged by what they say ({@link settledChange}): a new version of the product, and tasks of
 * `mise.toml`. A generated file counts as what it is, a file that some tests read; the sources it
 * comes from count for themselves. Those reasons give `full`; a change list that is empty or a
 * graph that cannot be built gives `fallback`, because something failed. Never fails; doubt means
 * the whole suite.
 */
export const select = (root: string, { changed, before }: Change): Effect.Effect<Selection> =>
  Effect.gen(function* () {
    if (changed.length === 0) return fallback("no changed file was found")
    const deleted = changed.filter((path) => !existsSync(join(root, path)))
    const settled = yield* settledChange(root, changed, before)
    const judged = changed.filter((path) => !settled.copies.has(path))
    const outside = blame(judged, (path) =>
      TEST_INFRASTRUCTURE.includes(path)
        ? "test infrastructure"
        : setsUp(path) && !(path === "mise.toml" && settled.tasks !== undefined)
          ? "it sets up the tools every test runs on"
          : undefined,
    )
    if (outside !== undefined) return full(`${outside} changed`)
    const graph = yield* buildGraph(root, {
      deleted,
      ...(settled.version === undefined ? {} : { version: settled.version }),
    })
    // What the runner scripts import decides the choice, and the preload files and what they import
    // run before every test file, so a change to any of them reaches every test.
    const runners = walk(
      graph.edges,
      TEST_INFRASTRUCTURE.filter((file) => graph.files.has(file)),
    )
    const preload = walk(
      graph.edges,
      (yield* preloaded(root)).filter((file) => graph.files.has(file)),
    )
    const unseen = blame(judged, (path) =>
      !graph.files.has(path)
        ? "outside the graph"
        : MODULE.test(path) && runners.has(path)
          ? "test infrastructure, as the runner scripts import it"
          : preload.has(path)
            ? "preloaded before every test file"
            : undefined,
    )
    if (unseen !== undefined) return full(`${unseen} changed`)

    const reached = reaching(graph, [
      ...judged,
      ...(settled.tasks ?? []).flatMap((task) => graph.tasks.get(task) ?? []),
      ...(judged.includes(OS_LIST) ? yield* addedLines(root, OS_LIST, before) : []),
    ])
    const copied =
      settled.copies.size === 0
        ? new Set<string>()
        : reaching(
            graph,
            [...settled.copies].filter((path) => graph.files.has(path)),
          )
    const tests = [...graph.files]
      .filter((path) => TEST_FILE.test(path) && !deleted.includes(path))
      .toSorted()
    const chosen = tests.filter(
      (test) =>
        reached.has(test) ||
        graph.scanning.has(test) ||
        (copied.has(test) && graph.versioned.has(test)),
    )
    return {
      mode: "impact",
      reason: `${changed.length} changed ${changed.length === 1 ? "file reaches" : "files reach"} ${chosen.length} of ${tests.length} test files`,
      tests: chosen,
      total: tests.length,
    } satisfies Selection
  }).pipe(
    Effect.catch((error: GraphError | GitError) =>
      Effect.succeed(fallback(`the graph cannot be built (${error.message})`)),
    ),
  )

/** The test files on the lines a change adds to the list `path`. */
const addedLines = (root: string, path: string, before: Before) =>
  Effect.gen(function* () {
    const old = new Set(((yield* before(path)) ?? "").split("\n"))
    const text = yield* Effect.tryPromise({
      try: () => Bun.file(join(root, path)).text(),
      catch: () => new GraphError({ detail: `Cannot read ${quote(path)}` }),
    })
    return text
      .split("\n")
      .filter((line) => !old.has(line))
      .map((line) => line.split(" :: ")[0]?.trim() ?? "")
  })

/** The paths a Git command prints with `-z`. */
const listing = (repo: GitRepo, args: ReadonlyArray<string>) =>
  git(repo, args).pipe(
    Effect.flatMap((result) =>
      result.code === 0
        ? Effect.succeed(result.stdout.split("\0").filter((path) => path !== ""))
        : Effect.fail(
            new GitError({
              detail: `git ${args[0] ?? ""} failed: ${result.stderr.trim().slice(-300)}`,
            }),
          ),
    ),
  )

/** Reads files as they are in a commit. */
const textAt =
  (repo: GitRepo, commit: string): Before =>
  (path) =>
    git(repo, ["show", `${commit}:${path}`]).pipe(
      Effect.map(({ code, stdout }) => (code === 0 ? stdout : undefined)),
    )

/**
 * The files a pull request run changes. GitHub checks out the merge of the head into the base, so
 * the change is the diff from its first parent. `HEAD^2` must exist too: a commit with one parent
 * would show only its own change and hide the rest of the branch.
 */
const changedByMerge = (repo: GitRepo) =>
  Effect.gen(function* () {
    for (const parent of ["HEAD^1", "HEAD^2"])
      yield* resolve(repo, `${parent}^{commit}`).pipe(
        Effect.mapError(
          () =>
            new GitError({
              detail: `${parent} cannot be read; the checkout needs fetch-depth 2 and a merge commit`,
            }),
        ),
      )
    const changed = yield* listing(repo, [
      "diff",
      "--name-only",
      "-z",
      "--no-renames",
      "HEAD^1",
      "HEAD",
      "--",
    ])
    return { changed, before: textAt(repo, "HEAD^1") }
  })

/** The files changed since `ref` forked from the checkout: committed, uncommitted and new. */
const changedSince = (repo: GitRepo, ref: string) =>
  Effect.gen(function* () {
    if (ref.startsWith("-")) return yield* new GitError({ detail: `"${ref}" is not a revision` })
    const base = yield* resolve(repo, `${ref}^{commit}`)
    const forked = yield* gitOut(repo, ["merge-base", base, "HEAD"])
    const [tracked, added] = yield* Effect.all([
      listing(repo, ["diff", "--name-only", "-z", "--no-renames", forked, "--"]),
      listing(repo, ["ls-files", "-z", "--others", "--exclude-standard"]),
    ])
    return {
      changed: [...new Set([...tracked, ...added])].toSorted(),
      before: textAt(repo, forked),
    }
  })

/** Where the change comes from: the pull request event of Actions, or a named base to compare with. */
export interface PlanOptions {
  /** The event name (`GITHUB_EVENT_NAME`). */
  readonly event?: string | undefined
  /** The branch a pull request targets (`GITHUB_BASE_REF`). */
  readonly into?: string | undefined
  /** A named base to compare with, for a run outside Actions. */
  readonly base?: string | undefined
}

/** The options of a run: the Actions environment, and the base named on the command line if any. */
export const planOptions = (
  env: Readonly<Record<string, string | undefined>>,
  base: string | undefined,
): PlanOptions => ({
  event: env["GITHUB_EVENT_NAME"],
  into: env["GITHUB_BASE_REF"],
  base,
})

/**
 * Chooses the tests for the checkout in `root`. A pull request run (`event` is `pull_request`) or a
 * run against a named `base` is chosen by what the change reaches ({@link select}), except a pull
 * request into main, which runs everything. Every other run gives the whole suite as `full`; an
 * unreadable base and any failure give it as `fallback`.
 */
export const plan = (
  root: string,
  { event, into, base }: PlanOptions,
): Effect.Effect<Selection> => {
  if (event === "pull_request" && into === RELEASE_BRANCH)
    return Effect.succeed(full(`the pull request targets ${RELEASE_BRANCH}, the release branch`))
  if (base === undefined && event !== "pull_request")
    return Effect.succeed(
      full(
        event === undefined || event === ""
          ? "no base was given and this is not a pull request run"
          : `the event is ${quote(event)}, not a pull request`,
      ),
    )
  const repo: GitRepo = { dir: root, env: {} }
  return (base === undefined ? changedByMerge(repo) : changedSince(repo, base)).pipe(
    Effect.flatMap((change) => select(root, change)),
    Effect.catch((error: GitError) =>
      Effect.succeed(fallback(`the base cannot be read (${error.message})`)),
    ),
  )
}

/**
 * The `bun test` files for a selection: every file for either whole suite, none for an empty
 * impact.
 */
export const testFiles = (selection: Selection): ReadonlyArray<string> | "all" | "none" =>
  selection.mode !== "impact" ? "all" : selection.tests.length === 0 ? "none" : selection.tests

/**
 * Whether a run may repeat the saved result of a test instead of running it: a pull request into
 * any branch but main, or a run against a named base. A push and a pull request into main are the
 * last gates before a publication, so they always run their tests.
 */
export const mayReuse = ({ event, into, base }: PlanOptions): boolean =>
  base !== undefined || (event === "pull_request" && into !== RELEASE_BRANCH)

/**
 * The mode a run writes to its step output. A whole suite that could repeat saved results is
 * `reused` rather than `full`, so it is never recorded as a fresh run.
 */
export const modeOf = (selection: Selection, reuses: boolean, root: string) =>
  reuses && selection.mode === "full" && hasResults(root) ? "reused" : selection.mode

const repoRoot = join(import.meta.dir, "..")

/** Every test file Git tracks in `root`, as `bun test` with no arguments finds them. */
const everyTest = async (root: string): Promise<ReadonlyArray<string>> =>
  (await $`git ls-files -z`.cwd(root).quiet().text())
    .split("\0")
    .filter((path) => TEST_FILE.test(path) && existsSync(join(root, path)))

/**
 * Runs the files, or every test file for `"all"`, through the saved results
 * (`scripts/test-cache.ts`), with the split of `shard` made from the recorded durations.
 */
export const reuseTests = async (
  files: ReadonlyArray<string> | "all",
  root: string = repoRoot,
  shard?: Shard,
): Promise<number> => {
  const { files: durations } = (await Bun.file(join(root, timingsFor())).json()) as {
    readonly files: Readonly<Record<string, number>>
  }
  const listed = files === "all" ? await everyTest(root) : files
  const mine = shard === undefined ? listed : partOf(listed, shard, durations)
  if (mine.length === 0) return 0
  if (process.platform !== "darwin") return cachedTest(mine, root)
  const digests = await Effect.runPromise(
    buildGraph(root).pipe(
      Effect.flatMap((graph) => Effect.promise(() => digestsOf(mine, root, graph))),
      // Without the graph nothing is known of a test, so each one runs.
      Effect.catch(() => Effect.succeed(new Map<string, string>())),
    ),
  )
  return digestedTest(mine, root, digests, (args) => bunTest(args, true, root))
}

/**
 * The per-file durations that let `--parallel` start the slowest files first and `--shard` keep the
 * parts equal.
 */
export const timingsFor = (): string => "scripts/test-timings.json"

/**
 * The arguments of `bun test` (after `bun`): the options `mise run test:run` uses, then `args`
 * unchanged, one argument each. A caller writes a test file as `./path`, which Bun reads as a file
 * rather than a filter. No `args` runs every test file, so a caller passes none only for the full
 * suite. A `shard` runs one part of the files, split by the recorded durations so that the parts
 * take about as long as each other.
 */
export const bunTestArguments = (
  args: ReadonlyArray<string>,
  parallel: boolean,
  shard?: Shard,
): string[] => [
  "test",
  "--timeout",
  "30000",
  ...(parallel ? ["--parallel", `--timings=${timingsFor()}`] : []),
  ...(shard === undefined ? [] : [`--shard=${shard.index}/${shard.count}`]),
  ...args,
]

/** Runs `bun test` with {@link bunTestArguments} in `root` and returns its exit code. */
export const bunTest = async (
  args: ReadonlyArray<string>,
  parallel: boolean,
  root: string = repoRoot,
  shard?: Shard,
): Promise<number> => {
  const result = await $`${process.execPath} ${bunTestArguments(args, parallel, shard)}`
    .cwd(root)
    .nothrow()
  return result.exitCode
}

/**
 * The choice and why, one test file per line when the selection is not the whole suite. File names
 * and reasons are printed with their control characters escaped, so none can start a log line.
 */
export const describeSelection = (selection: Selection): string => {
  const reason = printable(selection.reason)
  if (selection.mode === "impact")
    return [
      `Test impact: ${reason}`,
      ...selection.tests.map((test) => `  ${printable(quote(test))}`),
    ].join("\n")
  return selection.mode === "full"
    ? `Test impact: running the full suite, because ${reason}`
    : `Test impact: running the full suite after a failure to choose, and recording nothing (${reason})`
}

/** Prints {@link describeSelection}. */
export const report = (selection: Selection) => Console.log(describeSelection(selection))

/** Appends lines to the step's output file; without one (a run outside Actions) it does nothing. */
export const appendOutput = (output: string | undefined, lines: ReadonlyArray<string>) =>
  output === undefined || output === ""
    ? Effect.void
    : Effect.tryPromise({
        // Bun has no append; `appendFile` also cannot lose a line another step wrote meanwhile.
        try: () => appendFile(output, `${lines.join("\n")}\n`),
        catch: () => new OutputError({ detail: "Cannot write the step output" }),
      })

/** One of the equal parts a CI matrix splits the tests into, counted from 1. */
export interface Shard {
  readonly index: number
  readonly count: number
}

/** The options `[--base <ref>] [--shard <i>/<n>] [--reuse]` of the test runners. */
export interface RunOptions {
  readonly base?: string
  readonly shard?: Shard
  /** Repeat the saved result of a test whose files did not change, where {@link mayReuse} allows. */
  readonly reuse?: true
}

/**
 * Reads `[--base <ref>] [--shard <i>/<n>] [--reuse]`, or gives undefined when `args` holds anything
 * else.
 */
export const parseRunOptions = (args: ReadonlyArray<string>): RunOptions | undefined => {
  const valued = args.filter((arg) => arg !== "--reuse")
  if (args.length - valued.length > 1) return undefined
  let options: RunOptions = args.length === valued.length ? {} : { reuse: true }
  for (let at = 0; at < valued.length; at += 2) {
    const [flag, value] = valued.slice(at, at + 2)
    if (value === undefined) return undefined
    if (flag === "--base" && options.base === undefined) options = { ...options, base: value }
    else if (flag === "--shard" && options.shard === undefined) {
      const [, index, count] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value) ?? []
      if (index === undefined || Number(index) > Number(count)) return undefined
      options = { ...options, shard: { index: Number(index), count: Number(count) } }
    } else return undefined
  }
  return options
}

/** Reads `plan|run` and its options. */
const parseArguments = (args: ReadonlyArray<string>) => {
  const [command, ...rest] = args
  const options = parseRunOptions(rest)
  return (command === "plan" || command === "run") && options !== undefined
    ? Effect.succeed({ command, ...options })
    : Effect.fail(new Usage({ args }))
}

/**
 * Runs `plan` (prints the choice) or `run` (prints it, runs the chosen tests and sets the exit
 * code). `GITHUB_EVENT_NAME` and `GITHUB_BASE_REF` say whether this is a pull request run and where
 * it goes, and `--base <ref>` compares with a named base instead (`--base dev` for the tests a
 * local change affects). `run` is the process that tests, so it alone writes the step output `mode`
 * (`full`, `reused`, `fallback` or `impact`) to `GITHUB_OUTPUT`, and only after the tests passed: a
 * later step that reads it records a tree as fully validated only for a `full` run, and a run that
 * failed to choose or chose by impact records nothing. `--shard <i>/<n>` runs one part of the
 * choice and writes `mode-<i>` instead, so the jobs of a matrix do not overwrite each other.
 * `--reuse` repeats saved results where {@link mayReuse} allows it, and a whole suite that could do
 * so is `reused` rather than `full`, so it is never recorded as a fresh run. Prints a failure and
 * sets a failing exit code. `runTests` stands in for {@link bunTest}, which tests replace.
 */
export const main = (
  args: ReadonlyArray<string>,
  env: Record<string, string | undefined>,
  root: string = repoRoot,
  runTests: typeof bunTest = bunTest,
  runSaved: typeof reuseTests = reuseTests,
) =>
  Effect.gen(function* () {
    const { command, base, shard, reuse } = yield* parseArguments(args)
    const selection = yield* plan(root, planOptions(env, base))
    yield* report(selection)
    if (command === "plan") return
    const files = testFiles(selection)
    if (files === "none") yield* Console.log("No test file is affected.")
    const reuses = reuse === true && mayReuse(planOptions(env, base))
    const mode = modeOf(selection, reuses, root)
    const code =
      files === "none"
        ? 0
        : yield* Effect.promise(() =>
            reuses
              ? runSaved(files, root, shard)
              : runTests(
                  files === "all" ? [] : files.map((file) => `./${file}`),
                  true,
                  root,
                  shard,
                ),
          )
    const output = shard === undefined ? "mode" : `mode-${shard.index}`
    if (code === 0) yield* appendOutput(env["GITHUB_OUTPUT"], [`${output}=${mode}`])
    yield* Effect.sync(() => {
      process.exitCode = code
    })
  }).pipe(
    Effect.catch((error: OutputError | Usage) =>
      Console.error(printable(`error: ${error._tag}: ${error.message}`)).pipe(
        Effect.andThen(
          Effect.sync(() => {
            process.exitCode = error._tag === "Usage" ? 2 : 1
          }),
        ),
      ),
    ),
  )

if (import.meta.main) await Effect.runPromise(main(Bun.argv.slice(2), process.env))
