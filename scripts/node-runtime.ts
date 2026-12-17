import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, relative, resolve } from "node:path"

import { $ } from "bun"

import {
  AGENT_SOURCE,
  EXTENSION_SOURCE,
  HOST_MODULES,
  PUBLIC_SOURCE,
  RUNTIME_SOURCE,
  SHELL_SOURCE,
} from "../packages/integrations/pi/src/generate.ts"

/**
 * The files Node starts, relative to the repository root: the Pi extension, which Pi loads in its
 * Node process; the Node launchers behind the package's `bin` entries; and the bundles the
 * launchers and the extension start, with Bun when it is found and with Node otherwise (the CLI
 * that the extension, the model and Codex run, the public installer CLI and the bash tool's shell).
 * Every module these import must run on Node too.
 */
export const NODE_ENTRIES: ReadonlyArray<string> = [
  EXTENSION_SOURCE,
  "packages/integrations/pi/src/launcher.js",
  "packages/integrations/pi/src/public-bin.js",
  "packages/integrations/pi/src/agent-bin.js",
  RUNTIME_SOURCE,
  PUBLIC_SOURCE,
  AGENT_SOURCE,
  SHELL_SOURCE,
]

/**
 * The runtime layer, relative to the repository root: the one folder of the Node code that may use
 * `Bun`, because each of its functions takes Bun's path when Bun runs it and Node's otherwise.
 */
export const RUNTIME_LAYER = "packages/core/src/platform/"

const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/

/**
 * The repository's own modules that {@link NODE_ENTRIES} import, relative to `root` and sorted, as
 * Bun's bundler resolves them for Node with the Pi host modules left out. A file imported as text
 * (`with { type: "text" }`) is data, not code, and is left out, as are installed packages.
 */
export const nodeModules = async (
  root: string,
  entries: ReadonlyArray<string> = NODE_ENTRIES,
): Promise<ReadonlyArray<string>> => {
  const built = await Bun.build({
    entrypoints: entries.map((entry) => join(root, entry)),
    target: "node",
    root,
    // `bun` and `bun:*` stay imports, so the check below can name the file that imports them.
    external: [...HOST_MODULES.flatMap((name) => [name, `${name}/*`]), "bun", "bun:*"],
    metafile: true,
  })
  if (!built.success || built.metafile === undefined)
    throw new AggregateError(built.logs, "the Node entries do not bundle")
  const inputs = Object.entries(built.metafile.inputs)
  const data = new Set(
    inputs.flatMap(([, input]) =>
      input.imports
        .filter((entry) => entry.with?.["type"] !== undefined && entry.with["type"] !== "json")
        .map((entry) => entry.path),
    ),
  )
  return inputs
    .map(([path]) => relative(root, resolve(root, path)).replaceAll("\\", "/"))
    .filter((path) => CODE.test(path) && !path.includes("node_modules/") && !data.has(path))
    .toSorted()
}

/** The Oxlint rules that find Bun in code: the global, `globalThis.Bun` and the `bun` modules. */
const LINT_CONFIG = {
  plugins: ["eslint"],
  categories: { correctness: "off" },
  rules: {
    "no-restricted-globals": [
      "error",
      {
        name: "Bun",
        message: `this code also runs on Node; use the runtime layer (${RUNTIME_LAYER})`,
      },
    ],
    "no-restricted-properties": [
      "error",
      {
        object: "globalThis",
        property: "Bun",
        message: `this code also runs on Node; use the runtime layer (${RUNTIME_LAYER})`,
      },
    ],
    "no-restricted-imports": [
      "error",
      {
        paths: [{ name: "bun", message: `Node has no bun module; use ${RUNTIME_LAYER}` }],
        patterns: [{ group: ["bun:*"], message: `Node has no bun: modules; use ${RUNTIME_LAYER}` }],
      },
    ],
  },
}

// The `import.meta` fields only Bun has. `import.meta.dirname` and `import.meta.filename` are on
// both runtimes; `import.meta.main` reached Node only in 24.2.
const BUN_FIELDS = "dir|path|main|require|resolveSync|env"
const META = String.raw`\bimport\s*\.\s*meta`

// What is looked for in code whose comments are blanked, so that a use that spans lines is found:
// a field read, an index by a string, a destructuring of `import.meta`, `require` of a `bun`
// module, and the `Bun` global reached through `globalThis` held in a name or in parentheses.
const BUN_USES: ReadonlyArray<{
  readonly pattern: RegExp
  readonly reason: (match: RegExpExecArray) => string
}> = [
  {
    pattern: new RegExp(String.raw`${META}\s*\.\s*(${BUN_FIELDS})\b`, "g"),
    reason: (match) => metaReason(match[1]),
  },
  {
    pattern: new RegExp(String.raw`${META}\s*\[\s*(["'\x60])(${BUN_FIELDS})\1\s*\]`, "g"),
    reason: (match) => metaReason(match[2]),
  },
  {
    pattern: new RegExp(
      String.raw`\{[^{}]*\b(${BUN_FIELDS})\b[^{}]*\}\s*=\s*import\s*\.\s*meta\b`,
      "g",
    ),
    reason: (match) => metaReason(match[1]),
  },
  {
    pattern: /\brequire\s*\(\s*(["'`])bun(?::[^"'`]*)?\1\s*\)/g,
    reason: () => `require of a bun module is Bun's only; use the runtime layer (${RUNTIME_LAYER})`,
  },
  {
    pattern:
      /\(\s*globalThis\b[^()]*\)\s*\.\s*Bun\b|\b(?:globalThis|global|self)\s*\[\s*["']Bun["']\s*\]/g,
    reason: () =>
      `the Bun global through globalThis is Bun's only; use the runtime layer (${RUNTIME_LAYER})`,
  },
]

function metaReason(field: string | undefined): string {
  return `import.meta.${field ?? ""} is Bun's only; use import.meta.dirname, import.meta.filename or the runtime layer (${RUNTIME_LAYER})`
}

// A string (kept, so a quote in it starts no comment; one that does not end on its line ends
// there, as a quote inside a regular expression does) or a comment (blanked), whichever comes first.
const STRING_OR_COMMENT =
  /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|`(?:\\[\s\S]|[^`\\])*`?/g

/**
 * The text with each comment replaced by spaces, line breaks kept, so that offsets, lines and
 * columns stay and only code is left to search.
 */
export const withoutComments = (text: string): string =>
  text.replaceAll(STRING_OR_COMMENT, (piece) =>
    piece.startsWith("//") || piece.startsWith("/*") ? piece.replaceAll(/[^\n]/g, " ") : piece,
  )

/**
 * Every use of Bun in `files` (relative to `root`), one `file:line:column: reason` each, in file
 * order: the `Bun` global and `globalThis.Bun` (Oxlint, by scope, so a string or a comment that
 * says "Bun" is not one), a `bun` or `bun:*` import, static or dynamic, or `require` of one, and an
 * `import.meta` field only Bun has, read, indexed by a string or destructured, on one line or
 * several. A type that names `Bun` is not a use: it leaves nothing behind at run time.
 */
export const bunUses = async (
  root: string,
  files: ReadonlyArray<string>,
): Promise<ReadonlyArray<string>> => {
  if (files.length === 0) return []
  const scratch = await mkdtemp(join(tmpdir(), "node-runtime-"))
  try {
    const config = join(scratch, "oxlintrc.json")
    await writeFile(config, JSON.stringify(LINT_CONFIG))
    const oxlint = join(import.meta.dirname, "..", "node_modules", ".bin", "oxlint")
    const linted = await $`${oxlint} -c ${config} --no-ignore --format unix ${files}`
      .cwd(root)
      .quiet()
      .nothrow()
    const found = linted.stdout
      .toString()
      .split("\n")
      .filter((line) => /^[^:\s][^:]*:\d+:\d+: .*\(no-restricted-[a-z]+\)\]$/.test(line))
      .map((line) => line.replace(/ \[\w+\/eslint\(no-restricted-[a-z]+\)\]$/, ""))
      // Oxlint drops the message of an import rule, so the way forward is added here.
      .map((line) =>
        line.includes(RUNTIME_LAYER)
          ? line
          : `${line} This code also runs on Node; use the runtime layer (${RUNTIME_LAYER}).`,
      )
    for (const file of files) {
      const code = withoutComments(await Bun.file(join(root, file)).text())
      for (const { pattern, reason } of BUN_USES)
        for (const match of code.matchAll(pattern)) {
          const before = code.slice(0, match.index)
          const line = before.split("\n").length
          const column = match.index - (before.lastIndexOf("\n") + 1) + 1
          const place = `${file}:${line}:${column}`
          // Oxlint may have found the same use already.
          if (!found.some((entry) => entry.startsWith(`${place}: `)))
            found.push(`${place}: ${reason(match)}`)
        }
    }
    if (linted.exitCode !== 0 && found.length === 0)
      throw new Error(`oxlint failed: ${linted.stderr.toString()}${linted.stdout.toString()}`)
    return found.toSorted((a, b) => a.localeCompare(b, "en", { numeric: true }))
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

/** The modules of {@link NODE_ENTRIES} outside {@link RUNTIME_LAYER}, which must not use Bun. */
export const checkedModules = async (root: string): Promise<ReadonlyArray<string>> =>
  (await nodeModules(root)).filter((path) => !path.startsWith(RUNTIME_LAYER))

if (import.meta.main) {
  const root = resolve(import.meta.dirname, "..")
  const uses = await bunUses(root, await checkedModules(root))
  for (const use of uses) console.log(use)
  process.exitCode = uses.length === 0 ? 0 : 1
}
