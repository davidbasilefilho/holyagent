import { existsSync } from "node:fs"
import { appendFile } from "node:fs/promises"
import { join, posix } from "node:path"

import { $ } from "bun"
import { Console, Data, Effect, Schema } from "effect"

import { git, GitError, gitOut, resolve, type GitRepo } from "./reconcile-git.ts"
import { cachedTest, hasResults, partOf } from "./test-cache.ts"
import { manifestFiles } from "./update-dependencies.ts"

/** The module graph of the repository cannot be built, so no selection can be trusted. */
export class GraphError extends Data.TaggedError("GraphError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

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
 * request into main, a change an import graph cannot see). `fallback` is the whole suite too, but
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

/** A path or name as a JSON string, so a crafted file name shows as text on one log line. */
const quote = (value: string): string => JSON.stringify(value)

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

/** The modules the graph covers. Everything else a change touches is invisible to an import. */
const MODULE = /\.(?:ts|tsx|js|mjs)$/

/** The files `bun test` runs: `*.test.*`, `*_test.*`, `*.spec.*` and `*_spec.*`. */
const TEST_FILE = /(?:\.|_)(?:test|spec)\.[cm]?[jt]sx?$/

/** Generated output. The build writes it from the sources, so it has no imports of its own. */
const GENERATED = /(?:^|\/)dist(?:-standalone)?\//

/**
 * A quoted path that names a generated folder (`"dist"`, `` `../dist/x.js` ``). A module with one
 * can read generated files, so a change to any of them counts as a change to that module.
 */
const NAMES_GENERATED = /["'`/]dist(?:-standalone)?["'`/]/

/**
 * The roots of what decides which tests run and how: the two runner scripts and the files they
 * read. A change to one of them, or to anything the runner scripts import (found in the module
 * graph, not listed here), runs everything.
 */
export const TEST_INFRASTRUCTURE: ReadonlyArray<string> = [
  "scripts/test-impact.ts",
  "scripts/test-os.ts",
  "scripts/os-sensitive-tests.txt",
  "scripts/test-timings.json",
]

const LOADERS = { ".ts": "ts", ".tsx": "tsx", ".js": "js", ".mjs": "js" } as const
const SUFFIXES = [".ts", ".tsx", ".js", ".mjs"] as const

// A test that locates itself in the repository (`import.meta.dir`, `process.cwd()`) and then lists
// files or runs a process can read or execute any source without importing it. The text decides,
// so there is no list to keep. An anchor on a line that names a module file (`new URL("../src/x.ts",
// import.meta.url)`) is not counted: the graph follows that path as an import.
//
// A limit, accepted: a test with no such anchor that reaches a module only through a path it builds
// from variables (`join(root, folder, name)` with nothing that names the module, and no listing or
// process) has no edge to it, so a change to that module alone does not select the test. The type
// check, the gates and every full run still cover it.
const ANCHOR = /import\.meta\.(?:dir|dirname|path|filename|url)|process\.cwd\(\)|__dirname/
const ENUMERATES = /readdirSync|readdir\(|\bGlob\b|globSync|\.glob\(|ls-files|git grep/
const SPAWNS = /Bun\.spawn|spawnSync|\$`|execSync|execFileSync|child_process/
const MODULE_LITERAL = /["'`][^"'`\s*?{}]*[\w-]\.(?:m?[jt]s|tsx)["'`]/

/**
 * Whether a test's own text can read the repository's sources without importing them: it anchors
 * itself in the repository and also lists files or runs a process. A test that only lists a
 * temporary folder has no anchor and is not counted.
 *
 * @example
 *   scansRepository('const root = join(import.meta.dir, ".."); readdirSync(root)') // true
 */
export const scansRepository = (text: string): boolean =>
  text.split("\n").some((line) => ANCHOR.test(line) && !MODULE_LITERAL.test(line)) &&
  (ENUMERATES.test(text) || SPAWNS.test(text))

// Bun scans the import specifiers. Every other string that names a module or a folder of the
// repository counts as an edge too, because tests spawn a CLI entry file and read sources by path.
// This file is one of the runner scripts whose import closure is test infrastructure, so it names
// no module of the product in quotes: a quoted path here would link every change to it to "full".
// A path a comment cites is not one the module reads, and counting it links unrelated modules: one
// comment that names a test makes the module that holds it depend on all the test imports. Only a
// comment that starts its line is removed, since `//` further on can be inside a string.
const COMMENT = /^[ \t]*(?:\/\/.*|\/\*[\s\S]*?\*\/)/gm
const LITERAL = /"([^"\\\n]*)"|'([^'\\\n]*)'|`([^`\\\n$]*)`/g
const IMPORT_SPECIFIER = /\b(?:from|import|require)\s*\(?\s*(?:"[^"\n]*"|'[^'\n]*')/g
const PATHLIKE = /^[\w@.\-/]+$/
// A template literal with an interpolation, as in a dynamic import of a per-type module: the text
// before the first interpolation names a folder and the text after the last one ends the file name.
// It names a module when it ends in a module extension or is the argument of import() or
// require(); any other template (a command line that starts with a folder and an interpolated
// file) names no module, and counting it would link every module of its folder.
const TEMPLATE = /(\b(?:import|require)\s*\(\s*)?`([^`\n]*\$\{[^`\n]*)`/g

// These files carry many fields this program does not own, so each struct names the fields it reads
// and keeps an explicit open rest, which a strict decode accepts.
const Fields = Schema.Record(Schema.String, Schema.Unknown)
const Manifest = Schema.StructWithRest(
  Schema.Struct({
    name: Schema.optionalKey(Schema.String),
    main: Schema.optionalKey(Schema.String),
    module: Schema.optionalKey(Schema.String),
    exports: Schema.optionalKey(Schema.Unknown),
  }),
  [Fields],
)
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
const strict = { onExcessProperty: "error" } as const

interface Workspace {
  readonly name: string
  readonly dir: string
  readonly manifest: typeof Manifest.Type
}

/**
 * The module graph: what each module imports or names by path, which tests scan the repository and
 * which modules name a generated folder.
 */
export interface Graph {
  readonly modules: ReadonlySet<string>
  readonly edges: ReadonlyMap<string, ReadonlySet<string>>
  readonly scanning: ReadonlySet<string>
  readonly readsGenerated: ReadonlySet<string>
}

const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const list = map.get(key)
  if (list === undefined) map.set(key, [value])
  else list.push(value)
}

const leaves = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : Array.isArray(value)
      ? value.flatMap(leaves)
      : value !== null && typeof value === "object"
        ? Object.values(value).flatMap(leaves)
        : []

/**
 * The files a workspace package maps `subpath` ("." or "./x") to, through `exports` or its
 * fallbacks.
 */
const exported = ({ dir, manifest }: Workspace, subpath: string): string[] => {
  const { exports, main, module } = manifest
  const inside = (file: string) => posix.join(dir, file)
  if (exports === undefined)
    return [subpath === "." ? (module ?? main ?? "index") : subpath].map(inside)
  const keyed =
    exports !== null &&
    typeof exports === "object" &&
    !Array.isArray(exports) &&
    Object.keys(exports).some((key) => key.startsWith("."))
  const table: Record<string, unknown> = keyed
    ? (exports as Record<string, unknown>)
    : { ".": exports }
  if (Object.hasOwn(table, subpath)) return leaves(table[subpath]).map(inside)
  // The longest `./prefix/*` pattern that matches wins, as Node resolves it.
  let best: { key: string; prefix: string; suffix: string } | undefined
  for (const key of Object.keys(table)) {
    const star = key.indexOf("*")
    if (star < 0) continue
    const prefix = key.slice(0, star)
    const suffix = key.slice(star + 1)
    if (
      subpath.length >= key.length - 1 &&
      subpath.startsWith(prefix) &&
      subpath.endsWith(suffix) &&
      (best === undefined || prefix.length > best.prefix.length)
    )
      best = { key, prefix, suffix }
  }
  if (best === undefined) return []
  const part = subpath.slice(best.prefix.length, subpath.length - best.suffix.length)
  return leaves(table[best.key]).map((file) => inside(file.replaceAll("*", part)))
}

/** The workspace packages of the repository, from the `workspaces` of the root `package.json`. */
const workspaces = (root: string) =>
  manifestFiles(root).pipe(
    Effect.mapError((error) => new GraphError({ detail: error.message })),
    Effect.flatMap((files) =>
      Effect.forEach(files, (file) =>
        Effect.tryPromise({
          try: () => Bun.file(join(root, file)).text(),
          catch: () => new GraphError({ detail: `Cannot read ${quote(file)}` }),
        }).pipe(
          Effect.flatMap((text) =>
            Schema.decodeUnknownEffect(Schema.fromJsonString(Manifest), strict)(text),
          ),
          Effect.mapError(() => new GraphError({ detail: `Cannot decode ${quote(file)}` })),
          Effect.map((manifest): Workspace | undefined =>
            manifest.name === undefined
              ? undefined
              : { name: manifest.name, dir: posix.dirname(file), manifest },
          ),
        ),
      ),
    ),
    Effect.map((all) => all.filter((workspace) => workspace !== undefined)),
  )

/** The paths of the modules the graph covers: tracked or new files, with `dist` folders left out. */
const listModules = (repo: GitRepo) =>
  git(repo, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).pipe(
    Effect.mapError((error) => new GraphError({ detail: error.message })),
    Effect.flatMap((result) =>
      result.code === 0
        ? Effect.succeed(
            [...new Set(result.stdout.split("\0"))]
              .filter((path) => MODULE.test(path) && !GENERATED.test(path))
              .toSorted(),
          )
        : Effect.fail(new GraphError({ detail: `git ls-files failed (${result.code})` })),
    ),
  )

/**
 * Builds the import graph of the repository's TypeScript and JavaScript: each module's static,
 * dynamic and `require` imports from `Bun.Transpiler.scanImports`, resolved to files when they are
 * relative or name a workspace package, plus the strings that name a module or a folder of the
 * repository (a test that spawns a CLI entry file depends on it). Anything it cannot read or parse
 * fails, because a graph with a hole selects too little.
 */
export const buildGraph = (root: string): Effect.Effect<Graph, GraphError> =>
  Effect.gen(function* () {
    const repo: GitRepo = { dir: root, env: {} }
    const [paths, packages] = yield* Effect.all([listModules(repo), workspaces(root)])
    const modules: ReadonlySet<string> = new Set(paths)
    const byName = new Map<string, string[]>()
    const folders = new Map<string, string[]>()
    for (const path of paths) {
      push(byName, posix.basename(path), path)
      for (let dir = posix.dirname(path); dir !== "."; dir = posix.dirname(dir))
        push(folders, dir, path)
    }

    const probe = (path: string): string | undefined => {
      const base = posix.normalize(path)
      const stem = base.replace(/\.m?js$/, "")
      return [
        base,
        ...SUFFIXES.map((suffix) => base + suffix),
        ...(stem === base ? [] : [`${stem}.ts`, `${stem}.tsx`]),
        ...SUFFIXES.map((suffix) => `${base}/index${suffix}`),
      ].find((candidate) => modules.has(candidate))
    }

    const importTarget = (from: string, specifier: string): string | undefined => {
      if (specifier.startsWith(".")) return probe(posix.join(posix.dirname(from), specifier))
      const owner = packages
        .filter(({ name }) => specifier === name || specifier.startsWith(`${name}/`))
        .toSorted((a, b) => b.name.length - a.name.length)[0]
      if (owner === undefined) return undefined
      return exported(owner, `.${specifier.slice(owner.name.length)}`)
        .map(probe)
        .find((found) => found !== undefined)
    }

    const literalTargets = (from: string, literal: string): ReadonlyArray<string> => {
      if (!PATHLIKE.test(literal)) return []
      const file = MODULE.test(literal)
      if (!file && !literal.includes("/")) return []
      if (literal.startsWith("./") || literal.startsWith("../")) {
        if (!/[^./]/.test(literal)) return []
        const target = posix.normalize(posix.join(posix.dirname(from), literal)).replace(/\/$/, "")
        return file ? (modules.has(target) ? [target] : []) : (folders.get(target) ?? [])
      }
      if (!file) return folders.get(literal.replace(/\/$/, "")) ?? []
      return (byName.get(posix.basename(literal)) ?? []).filter(
        (path) => path === literal || path.endsWith(`/${literal}`),
      )
    }

    const templateTargets = (
      from: string,
      template: string,
      imported: boolean,
    ): ReadonlyArray<string> => {
      const prefix = template.slice(0, template.indexOf("${"))
      const suffix = template.slice(template.lastIndexOf("}") + 1)
      if (!imported && !MODULE.test(suffix)) return []
      const slash = prefix.lastIndexOf("/")
      if (slash < 0 || !PATHLIKE.test(prefix) || !(suffix === "" || PATHLIKE.test(suffix)))
        return []
      const partial = prefix.slice(slash + 1)
      const relative = prefix.startsWith("./") || prefix.startsWith("../")
      const folder = (
        relative
          ? posix.join(posix.dirname(from), prefix.slice(0, slash + 1))
          : prefix.slice(0, slash)
      )
        .replace(/^(?:\.\/)+/, "")
        .replace(/\/+$/, "")
      const folded = posix.normalize(folder === "" ? "." : folder)
      if (folded.startsWith("..")) return []
      const below = folded === "." ? paths : (folders.get(folded) ?? [])
      const keepExtension = MODULE.test(suffix)
      return below.filter((path) => {
        const rest = folded === "." ? path : path.slice(folded.length + 1)
        const name = keepExtension ? rest : rest.replace(MODULE, "")
        return (
          name.length >= partial.length + suffix.length &&
          name.startsWith(partial) &&
          name.endsWith(suffix)
        )
      })
    }

    const transpilers = {
      ts: new Bun.Transpiler({ loader: "ts" }),
      tsx: new Bun.Transpiler({ loader: "tsx" }),
      js: new Bun.Transpiler({ loader: "js" }),
    }
    const edges = new Map<string, ReadonlySet<string>>()
    const scanning = new Set<string>()
    const readsGenerated = new Set<string>()
    yield* Effect.forEach(
      paths,
      (path) =>
        Effect.gen(function* () {
          const text = yield* Effect.tryPromise({
            try: () => Bun.file(join(root, path)).text(),
            catch: () => new GraphError({ detail: `Cannot read ${quote(path)}` }),
          })
          // A declaration file holds types only, and the scanner refuses ambient constants.
          const scanned = yield* Effect.try({
            try: () =>
              path.endsWith(".d.ts")
                ? []
                : transpilers[LOADERS[posix.extname(path) as keyof typeof LOADERS]].scanImports(
                    // The scanner refuses the `#!` line that Bun accepts when it runs the file.
                    text.startsWith("#!") ? `//${text.slice(2)}` : text,
                  ),
            catch: () => new GraphError({ detail: `Cannot parse ${quote(path)}` }),
          })
          const targets = new Set<string>()
          for (const { path: specifier } of scanned) {
            const target = importTarget(path, specifier)
            if (target !== undefined) targets.add(target)
          }
          const code = text.replace(COMMENT, "")
          const body = code.replace(IMPORT_SPECIFIER, "")
          for (const match of body.matchAll(LITERAL))
            for (const target of literalTargets(path, match[1] ?? match[2] ?? match[3] ?? ""))
              targets.add(target)
          for (const [, call, template = ""] of body.matchAll(TEMPLATE))
            for (const target of templateTargets(path, template, call !== undefined))
              targets.add(target)
          targets.delete(path)
          edges.set(path, targets)
          if (TEST_FILE.test(path) && scansRepository(text)) scanning.add(path)
          if (NAMES_GENERATED.test(code)) readsGenerated.add(path)
        }),
      { concurrency: 16 },
    )
    return { modules, edges, scanning, readsGenerated }
  })

/**
 * Every node reachable from `start` along `adjacency`, `start` included, going no further than
 * `ends`.
 */
const walk = (
  adjacency: ReadonlyMap<string, Iterable<string>>,
  start: Iterable<string>,
  ends: (node: string) => boolean = () => false,
) => {
  const first = new Set(start)
  const seen = new Set(first)
  const queue = [...seen]
  for (let next = queue.pop(); next !== undefined; next = queue.pop())
    for (const neighbor of !first.has(next) && ends(next) ? [] : (adjacency.get(next) ?? []))
      if (!seen.has(neighbor)) {
        seen.add(neighbor)
        queue.push(neighbor)
      }
  return seen
}

/**
 * The modules that import a changed one, directly or through others, and the changed ones. The walk
 * ends at a test file: a module that names one by path reads its text, which only a change to that
 * test alters.
 */
const reaching = (graph: Graph, changed: ReadonlyArray<string>) => {
  const importers = new Map<string, string[]>()
  for (const [module, targets] of graph.edges)
    for (const target of targets) push(importers, target, module)
  return walk(importers, changed, (path) => TEST_FILE.test(path))
}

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
      Schema.decodeUnknownEffect(
        Bunfig,
        strict,
      )(parsed).pipe(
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

/**
 * The tests a change to `changed` (repository-relative paths) can affect, or the whole suite when a
 * test could depend on the change in a way an import graph does not see: any file that is not a
 * TypeScript or JavaScript module of the graph (tests read Markdown, JSON, YAML and lockfiles
 * through the file system), a deleted file, and test infrastructure (the runner scripts, their
 * data, what they import and what `bunfig.toml` preloads). A generated file is the exception: it
 * affects the tests that reach a module naming a generated folder. Those reasons give `full`; a
 * change list that is empty or a graph that cannot be built gives `fallback`, because something
 * failed. Never fails; doubt means the whole suite.
 */
export const select = (root: string, changed: ReadonlyArray<string>): Effect.Effect<Selection> =>
  Effect.gen(function* () {
    if (changed.length === 0) return fallback("no changed file was found")
    const sources = changed.filter((path) => !GENERATED.test(path))
    const outside = blame(sources, (path) =>
      TEST_INFRASTRUCTURE.includes(path)
        ? "test infrastructure"
        : !MODULE.test(path)
          ? "not a TypeScript or JavaScript module"
          : undefined,
    )
    if (outside !== undefined) return full(`${outside} changed`)
    const graph = yield* buildGraph(root)
    // What the runner scripts import decides the choice, and the preload files and what they import
    // run before every test file, so a change to any of them reaches every test.
    const runners = walk(
      graph.edges,
      TEST_INFRASTRUCTURE.filter((file) => graph.modules.has(file)),
    )
    const preload = walk(
      graph.edges,
      (yield* preloaded(root)).filter((file) => graph.modules.has(file)),
    )
    const unseen = blame(sources, (path) =>
      !graph.modules.has(path)
        ? "deleted or outside the module graph"
        : runners.has(path)
          ? "test infrastructure, as the runner scripts import it"
          : preload.has(path)
            ? "preloaded before every test file"
            : undefined,
    )
    if (unseen !== undefined) return full(`${unseen} changed`)

    const reached = reaching(graph, [
      ...sources,
      ...(sources.length < changed.length ? graph.readsGenerated : []),
    ])
    const tests = [...graph.modules].filter((path) => TEST_FILE.test(path)).toSorted()
    const chosen = tests.filter((test) => reached.has(test) || graph.scanning.has(test))
    return {
      mode: "impact",
      reason: `${changed.length} changed ${changed.length === 1 ? "file reaches" : "files reach"} ${chosen.length} of ${tests.length} test files`,
      tests: chosen,
      total: tests.length,
    } satisfies Selection
  }).pipe(
    Effect.catch((error: GraphError) =>
      Effect.succeed(fallback(`the module graph cannot be built (${error.message})`)),
    ),
  )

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
    return yield* listing(repo, [
      "diff",
      "--name-only",
      "-z",
      "--no-renames",
      "HEAD^1",
      "HEAD",
      "--",
    ])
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
    return [...new Set([...tracked, ...added])].toSorted()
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
    Effect.flatMap((changed) => select(root, changed)),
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
  return mine.length === 0 ? 0 : cachedTest(mine, root)
}

/**
 * The per-file durations that let `--parallel` start the slowest files first and `--shard` keep the
 * parts equal. Windows has its own: it starts programs so slowly that a test full of Git takes 16
 * times as long there and most others 4, so the Linux times gave one part most of the work.
 */
export const timingsFor = (platform: string = process.platform): string =>
  platform === "win32" ? "scripts/test-timings-windows.json" : "scripts/test-timings.json"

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
  platform: string = process.platform,
): string[] => [
  "test",
  "--timeout",
  "30000",
  ...(parallel ? ["--parallel", `--timings=${timingsFor(platform)}`] : []),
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
const appendOutput = (output: string | undefined, lines: ReadonlyArray<string>) =>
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
    const mode = reuses && selection.mode === "full" && hasResults(root) ? "reused" : selection.mode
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
