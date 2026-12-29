import { join, posix } from "node:path"

import { Data, Effect, Schema } from "effect"

import { bloodPackages, programsBuilt, type BloodPackageError } from "./blood-packages.ts"
import { git, type GitRepo } from "./git.ts"
import { commandsOf, parseMise, tasksRun, type MiseError } from "./mise-tasks.ts"
import { manifestFiles } from "./update-dependencies.ts"

/** The module graph of the repository cannot be built, so no selection can be trusted. */
export class GraphError extends Data.TaggedError("GraphError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** A path or name as a JSON string, so a crafted file name shows as text on one log line. */
export const quote = (value: string): string => JSON.stringify(value)

/** The modules the graph covers. Everything else a change touches is invisible to an import. */
export const MODULE = /\.(?:ts|tsx|js|mjs)$/

/** The files `bun test` runs: `*.test.*`, `*_test.*`, `*.spec.*` and `*_spec.*`. */
export const TEST_FILE = /(?:\.|_)(?:test|spec)\.[cm]?[jt]sx?$/

/** Generated output. The build writes it from the sources, so it has no imports of its own. */
export const GENERATED = /(?:^|\/)dist(?:-standalone)?\//

/**
 * A path with a generated folder in it (`"dist"`, `` `${root}/dist/x.js` ``, `"claude/dist"`), and
 * the folder that holds it when the path says so.
 */
const NAMES_GENERATED = /(?:["'`/]|([\w-]+)\/)(dist(?:-standalone)?)(?=["'`/])/g

/** A module's names that come from another module: `export { x } from "./x.ts"`. */
const RE_EXPORT = /\bexport\s*(?:\*|\{[^}]*\})\s*from\s*"([^"]+)"/g

/** The sources of a package, which its programs are made from. */
const SOURCE = /^(?:apps|pkg)\/(?:.*\/)?src\//

/** The sites the benchmark measured, kept as data: nothing in them is code of this repository. */
const MEASURED = /^benchmark\/rounds\//

/** A new version of the product, and the one before it. */
export interface NewVersion {
  readonly from: string
  readonly to: string
}

/** A name for a version that a test imports. */
const IMPORTS_VERSION = /\bimport\s[^"]*version[^"]*"/i
const SPELLED_VERSION = /\b\d+\.\d+\.\d+\b/g

/** Whether a text spells out a version between two, which is older than one and not than the other. */
const spellsBetween = (text: string, { from, to }: NewVersion): boolean =>
  (text.match(SPELLED_VERSION) ?? []).some(
    (spelled) => Bun.semver.order(spelled, from) * Bun.semver.order(spelled, to) <= 0,
  )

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
// An anchor in the text of a program that a test writes, and a path spelled out below the current folder.
const NO_FOLDER = /\\\$\{process\.cwd\(\)\}|join\(process\.cwd\(\), "[^"]+"/g
const MODULE_LITERAL = /["'`][^"'`\s*?{}]*[\w-]\.(?:m?[jt]s|tsx)["'`]/

/**
 * The folder an anchor names: `join(import.meta.dir, "..", "x")` or `new URL("../x",
 * import.meta.url)`.
 */
const ANCHORED =
  /(?:join|resolve)\(\s*import\.meta\.(?:dir|dirname),((?:\s*"[^"]*"\s*,?)+)\)|new URL\("([^"]*)", import\.meta\.url\)/

/**
 * The folders whose files a test's own text can read without naming them, relative to the
 * repository: it anchors itself there and also lists files or runs a process. "." is the whole
 * repository, which is also the answer for an anchor this cannot resolve. A test that only lists a
 * temporary folder has no anchor, and one that uses its anchor only as the start of paths it spells
 * out (`join(root, "docs/a.md")`) names what it reads, so neither scans one.
 *
 * @example
 *   scannedFolders("pkg/a/x.test.ts", 'readdirSync(join(import.meta.dir, ".."))') // ["pkg"]
 */
export const scannedFolders = (path: string, text: string): ReadonlyArray<string> => {
  if (!ENUMERATES.test(text) && !SPAWNS.test(text)) return []
  return text.split("\n").flatMap((line) => {
    if (!ANCHOR.test(line.replace(NO_FOLDER, "")) || MODULE_LITERAL.test(line)) return []
    const name = /^\s*(?:export )?const (\w+) = /.exec(line)?.[1]
    if (name !== undefined) {
      const spelled = new RegExp(
        `\\b(?:join|resolve)\\(\\s*${name},\\s*"|\\$\\{${name}\\}/\\w`,
        "g",
      )
      const others = text
        .replace(line, "")
        .replace(spelled, "")
        .replace(COMMENT, "")
        .replace(/"[^"\n]*"/g, "")
      if (!new RegExp(`\\b${name}\\b`).test(others)) return []
    }
    const [, parts, url] = ANCHORED.exec(line) ?? []
    const steps = parts === undefined ? url : parts.replace(/[\s"]/g, "").replaceAll(",", "/")
    if (steps === undefined) return ["."]
    const folder = posix.join(posix.dirname(path), steps).replace(/\/$/, "")
    if (posix.extname(folder) !== "") return []
    return [folder.startsWith("..") ? "." : folder]
  })
}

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
/** The folder a call starts at and the strings it joins to it: `join(root, "starters", "web")`. */
const JOINED = /\b(?:join|resolve)\(\s*([\w.]+),((?:\s*"[^"\n]*"\s*(?:,|(?=\))))+)/g
/** A name for a folder of the repository: `const root = join(import.meta.dir, "..")`. */
const ANCHOR_NAME = /\bconst (\w+) = [^\n]*import\.meta\./g
/** The end of a path whose folder a variable holds: `${folder}/src/x.sh`. */
const TEMPLATE_END = /\}\/([\w@.\-/]+\.\w+)`/g
/** A module that takes its own folder with no path to go with it, and so builds one from variables. */
const OWN_FOLDER = /import\.meta\.(?:dir|dirname)(?:\s*$|,\s*[a-z]\w*\s*[,)])/m
/** A link of a Markdown document to a file beside it, without its heading. */
const LINK = /\]\(([\w@.\-/]+)(?:#[^)]*)?\)/g
/** A pattern of paths below a named folder. */
const GLOB = /^[\w@.-]+\/[\w@.\-/*]*\*[\w@.\-/*]*$/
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
const strict = { onExcessProperty: "error" } as const

/** What the change says that the graph needs to know. */
export interface GraphOptions {
  /** The files the change removes. */
  readonly deleted?: ReadonlyArray<string>
  readonly version?: NewVersion
}

const asGraphError = Effect.mapError(
  (error: BloodPackageError | GraphError | MiseError) => new GraphError({ detail: error.message }),
)

interface Workspace {
  readonly name: string
  readonly dir: string
  readonly manifest: typeof Manifest.Type
}

/**
 * What each file of the repository uses. A module uses what it imports or names by path, and a
 * package in Blood (its `package.blood`) uses its sources and the packages it depends on.
 */
export interface Graph {
  readonly files: ReadonlySet<string>
  readonly edges: ReadonlyMap<string, ReadonlySet<string>>
  /** The tests that can read any file of the repository. */
  readonly scanning: ReadonlySet<string>
  /** The tests that can tell the new version from the old, themselves or in the helpers beside them. */
  readonly versioned: ReadonlySet<string>
  /** The files that run each task of `mise.toml`. */
  readonly tasks: ReadonlyMap<string, ReadonlyArray<string>>
}

/** Adds a value to the list of a key. */
export const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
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

/** Every file of the repository, tracked or new. */
const listFiles = (repo: GitRepo) =>
  git(repo, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).pipe(
    Effect.mapError((error) => new GraphError({ detail: error.message })),
    Effect.flatMap((result) =>
      result.code === 0
        ? Effect.succeed(result.stdout.split("\0").filter((path) => path !== ""))
        : Effect.fail(new GraphError({ detail: `git ls-files failed (${result.code})` })),
    ),
  )

/**
 * Builds the graph of the repository: each module's static, dynamic and `require` imports from
 * `Bun.Transpiler.scanImports`, resolved to files when they are relative or name a workspace
 * package, the strings that name a file or a folder (a test that spawns a CLI entry file depends on
 * it), and the packages in Blood. `deleted` files are in it too, so what still names one is found.
 * Anything it cannot read or parse fails, because a graph with a hole selects too little.
 */
export const buildGraph = (
  root: string,
  { deleted = [], version }: GraphOptions = {},
): Effect.Effect<Graph, GraphError> =>
  Effect.gen(function* () {
    const repo: GitRepo = { dir: root, env: {} }
    const [listed, packages] = yield* Effect.all([listFiles(repo), workspaces(root)])
    const files: ReadonlySet<string> = new Set([...listed, ...deleted].toSorted())
    const gone = new Set(deleted)
    const paths = [...files].filter(
      (path) =>
        MODULE.test(path) && !GENERATED.test(path) && !MEASURED.test(path) && !gone.has(path),
    )
    const code = new Set(paths)
    const read = (path: string) =>
      Effect.tryPromise({
        try: () => Bun.file(join(root, path)).text(),
        catch: () => new GraphError({ detail: `Cannot read ${quote(path)}` }),
      })
    const byName = new Map<string, string[]>()
    const folders = new Map<string, string[]>()
    for (const path of files) {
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
      ].find((candidate) => files.has(candidate))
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

    const packageOf = (path: string) =>
      packages
        .map(({ dir }) => dir)
        .filter((dir) => path.startsWith(`${dir}/`))
        .toSorted((a, b) => b.length - a.length)[0] ?? "."

    const isPackage = new Set(packages.map(({ dir }) => dir))
    /**
     * What a module that names a folder can read there: generated files only if it names theirs,
     * and nothing of a whole package, which is where a command runs or a longer path starts.
     */
    const filesIn = (folder: string) => {
      const below = isPackage.has(folder) ? [] : (folders.get(folder) ?? [])
      return GENERATED.test(`${folder}/`) ? below : below.filter((path) => !GENERATED.test(path))
    }

    /**
     * The files whose path ends in `end`. A name of data without its folder is one of the module's
     * package, or the only one of the repository.
     */
    const ending = (from: string, end: string): ReadonlyArray<string> => {
      const found = (byName.get(posix.basename(end)) ?? []).filter(
        (path) => path === end || path.endsWith(`/${end}`),
      )
      // A module that reads a generated file names its folder.
      const own = GENERATED.test(end) ? found : found.filter((path) => !GENERATED.test(path))
      if (end.includes("/") || MODULE.test(end) || own.length === 1) return own
      const home = packageOf(from)
      return home === "." ? [] : own.filter((path) => path.startsWith(`${home}/`))
    }

    // A path in a string starts at the module, at its package or at the repository. A single word is
    // mostly the name of something else, so it stands for a file or a folder only where the module
    // `knows` that it is in the repository.
    const literalTargets = (
      from: string,
      literal: string,
      knows: { readonly file: boolean; readonly folder: boolean },
    ): ReadonlyArray<string> => {
      if (!PATHLIKE.test(literal) || !/[^./]/.test(literal) || literal.startsWith("/")) return []
      const path = posix.normalize(literal).replace(/\/$/, "")
      const word = !path.includes("/")
      const bases = path.startsWith("../")
        ? [posix.dirname(from)]
        : [posix.dirname(from), packageOf(from), "."]
      const targets = bases.map((base) => posix.join(base, path))
      if (!word || knows.file || MODULE.test(path)) {
        const found = targets.filter((target) => files.has(target))
        if (found.length > 0) return found
      }
      if (!word || knows.folder) {
        const below = targets.flatMap(filesIn)
        if (below.length > 0) return below
      }
      if (posix.extname(path) !== "")
        return !word || knows.file || MODULE.test(path)
          ? ending(from, path.replace(/^(?:\.\.\/)+/, ""))
          : []
      return word || path.startsWith("../")
        ? []
        : [...folders.keys()].filter((folder) => folder.endsWith(`/${path}`)).flatMap(filesIn)
    }

    const generatedFolders = new Set(
      [...files].flatMap((path) => /^.*?(?:^|\/)dist(?:-standalone)?(?=\/)/.exec(path)?.[0] ?? []),
    )
    /**
     * The generated files a module names, as whole folders: a path in it can end in a variable. A
     * folder named without its package (`${root}/dist`) is the one of the module's own package.
     */
    const generatedTargets = (from: string, text: string): ReadonlyArray<string> =>
      [...text.matchAll(NAMES_GENERATED)].flatMap(([, parent = "", folder = ""]) => {
        const named = [...generatedFolders].filter((path) =>
          parent === ""
            ? path === posix.join(packageOf(from), folder)
            : path.endsWith(`/${parent}/${folder}`),
        )
        return named.flatMap((path) => folders.get(path) ?? [])
      })

    const globTargets = (from: string, pattern: string): ReadonlyArray<string> =>
      [".", packageOf(from)].flatMap((base) => {
        const glob = new Bun.Glob(posix.join(base, pattern))
        return [...files].filter((path) => glob.match(path))
      })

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
      const below = folded === "." ? [...files] : (folders.get(folded) ?? [])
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
    const names = new Map<string, ReadonlyArray<string>>()
    const passes = new Map<string, ReadonlyArray<string>>()
    const speaking = new Set<string>()
    const isManifest = new Set(
      packages.map(({ dir }) => posix.join(dir, "package.json")).concat("package.json"),
    )
    const tasks = new Map<string, string[]>()
    const blood = yield* bloodPackages(
      new Set([...files].filter((path) => !gone.has(path))),
      read,
    ).pipe(asGraphError)
    for (const { manifest, uses } of blood.values()) edges.set(manifest, new Set(uses))
    const { tasks: declared = {} } = files.has("mise.toml")
      ? yield* read("mise.toml").pipe(Effect.flatMap(parseMise), asGraphError)
      : {}
    /** What the commands of a task, and of the tasks it runs, build and run. */
    const taskTargets = (task: string, seen = new Set<string>()): ReadonlyArray<string> => {
      if (seen.has(task)) return []
      seen.add(task)
      const command = commandsOf(declared[task] ?? {})
      const scripts = command.match(/[\w.\-/]+\.\w+/g) ?? []
      return [
        ...programsBuilt(command, blood),
        ...scripts.filter((path) => files.has(path)),
        ...tasksRun(command).flatMap((other) => taskTargets(other, seen)),
      ]
    }
    yield* Effect.forEach(
      paths,
      (path) =>
        Effect.gen(function* () {
          const text = yield* read(path)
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
          const own = text.replace(COMMENT, "")
          const body = own.replace(IMPORT_SPECIFIER, "")
          const anchors = new Set([...own.matchAll(ANCHOR_NAME)].map(([, name = ""]) => name))
          // A path joined to a folder that is not of the repository, as a temporary one, is no word of it.
          const words = body.replace(JOINED, (call, start: string, parts: string) => {
            const known = anchors.has(start) || /^(?:[A-Z][A-Z_]+|import\.meta\.\w+)$/.test(start)
            const joined = parts.replace(/[\s"]/g, "").replaceAll(",", "/").replace(/\/$/, "")
            for (const target of literalTargets(path, joined, { file: known, folder: known }))
              targets.add(target)
            return known ? call : ""
          })
          const literalsOf = (code: string) =>
            [...code.matchAll(LITERAL)].map((match) => match[1] ?? match[2] ?? match[3] ?? "")
          const loose = new Set(ANCHOR.test(own) ? literalsOf(words) : [])
          for (const literal of literalsOf(body)) {
            const file = loose.has(literal)
            for (const target of literalTargets(path, literal, { file, folder: false }))
              targets.add(target)
            if (GLOB.test(literal))
              for (const target of globTargets(path, literal)) targets.add(target)
          }
          for (const [, call, template = ""] of body.matchAll(TEMPLATE))
            for (const target of templateTargets(path, template, call !== undefined))
              targets.add(target)
          for (const [, end = ""] of body.matchAll(TEMPLATE_END))
            for (const target of ending(path, end)) targets.add(target)
          if (OWN_FOLDER.test(own))
            for (const target of filesIn(posix.dirname(path)))
              if (!code.has(target)) targets.add(target)
          for (const program of programsBuilt(own, blood)) targets.add(program)
          // A program in Blood in a folder below a module is there for the tests beside it.
          for (const { manifest } of blood.values())
            if (manifest.startsWith(`${posix.dirname(path)}/`)) targets.add(manifest)
          // The product names a task in what it says; a test or a script runs it.
          if (!SOURCE.test(path))
            for (const task of tasksRun(own)) {
              push(tasks, task, path)
              for (const target of taskTargets(task)) targets.add(target)
            }
          if (IMPORTS_VERSION.test(own) || (version !== undefined && spellsBetween(own, version)))
            speaking.add(path)
          if (TEST_FILE.test(path))
            for (const folder of scannedFolders(path, text))
              if (folder === ".") scanning.add(path)
              else for (const target of folders.get(folder) ?? []) targets.add(target)
          const generated = generatedTargets(path, own)
          if (TEST_FILE.test(path)) for (const target of generated) targets.add(target)
          else {
            for (const target of targets) if (GENERATED.test(target)) targets.delete(target)
            if (generated.length > 0) names.set(path, generated)
            const passed = [...own.matchAll(RE_EXPORT)].flatMap(
              ([, specifier = ""]) => importTarget(path, specifier) ?? [],
            )
            if (passed.length > 0) passes.set(path, passed)
          }
          targets.delete(path)
          edges.set(path, targets)
        }),
      { concurrency: 16 },
    )
    // Many modules name a generated folder, to write it, to publish it or for a test to read. Only the
    // tests that name one, or use a module that does, read it back.
    for (const path of paths)
      if (TEST_FILE.test(path)) {
        const own = edges.get(path) ?? new Set()
        const targets = new Set(own)
        for (const used of own)
          for (const source of [used, ...(passes.get(used) ?? [])])
            for (const file of names.get(source) ?? []) targets.add(file)
        edges.set(path, targets)
      }
    // A test that follows the links of a document reads what they lead to.
    yield* Effect.forEach(
      [...files].filter(
        (path) =>
          path.endsWith(".md") && !GENERATED.test(path) && !MEASURED.test(path) && !gone.has(path),
      ),
      (path) =>
        read(path).pipe(
          Effect.map((text) => {
            const linked = [...text.matchAll(LINK)]
              .map(([, link = ""]) => posix.join(posix.dirname(path), link))
              .filter((target) => target !== path && files.has(target))
            if (linked.length > 0) edges.set(path, new Set(linked))
          }),
        ),
      { concurrency: 16 },
    )
    for (const path of paths)
      for (const target of edges.get(path) ?? [])
        if (GENERATED.test(target) || isManifest.has(target)) speaking.add(path)
    const beside = new Map(
      paths
        .filter((path) => !SOURCE.test(path))
        .map((path) => [
          path,
          [...(edges.get(path) ?? [])].filter((used) => code.has(used) && !SOURCE.test(used)),
        ]),
    )
    const versioned = new Set(
      paths.filter(
        (path) => TEST_FILE.test(path) && !walk(beside, [path]).isDisjointFrom(speaking),
      ),
    )
    return { files, edges, scanning, versioned, tasks }
  })

/**
 * Every node reachable from `start` along `adjacency`, `start` included, going no further than
 * `ends`.
 */
export const walk = (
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
 * The files a test uses, directly or through others, and the test. Another test it names is read as
 * text, so what that one uses is not followed.
 */
export const usedBy = (graph: Graph, test: string): ReadonlySet<string> =>
  walk(graph.edges, [test], (path) => TEST_FILE.test(path))
