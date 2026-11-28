import { posix, win32 } from "node:path"

import { Effect, Option, Schema } from "effect"

import { fileSystem } from "../ports/filesystem.ts"
import { type Env, homeDirectory } from "./environment.ts"
import { hint, pass, present } from "./report.ts"
import { comparableToolPath, Shell, toolPathExclusions, type WhichOptions } from "./shell.ts"

/** The standalone search programs behind `holyagent-cli rg` and `holyagent-cli fd`. */
export const TOOLS = ["rg", "fd"] as const

/** One of the search programs: ripgrep (`rg`) or fd (`fd`). */
export type Tool = (typeof TOOLS)[number]

/** What a search program is called and which executables can be it. */
export interface SearchTool {
  /** The program's name in words. */
  readonly title: string
  /** The executables to try in order, the first on PATH wins. */
  readonly commands: ReadonlyArray<string>
}

/** The search programs by the command that runs each. fd is `fdfind` on Debian and Ubuntu. */
export const SEARCH_TOOLS: Readonly<Record<Tool, SearchTool>> = {
  rg: { title: "ripgrep", commands: ["rg"] },
  fd: { title: "fd", commands: ["fd", "fdfind"] },
}

/** How to install both programs, by platform: the platform and the commands to run, in order. */
export const INSTALL_COMMANDS: ReadonlyArray<readonly [platform: string, ...commands: string[]]> = [
  ["macOS", "brew install ripgrep fd"],
  ["Debian/Ubuntu", "sudo apt install ripgrep fd-find"],
  ["Fedora", "sudo dnf install ripgrep fd-find"],
  ["Arch", "sudo pacman -S ripgrep fd"],
  ["Windows", "winget install BurntSushi.ripgrep.MSVC", "winget install sharkdp.fd"],
]

/** The general installation advice used in documentation and when no platform help is available. */
export const installAdvice: string = `install ripgrep and fd with your package manager (${INSTALL_COMMANDS.map(
  ([platform, ...commands]) =>
    `${platform}: ${commands.map((command) => `\`${command}\``).join(" and ")}`,
).join("; ")}), then open a new terminal so PATH picks them up`

/**
 * What stops working while a program is missing, for the lines that report it: the `holyagent-cli`
 * search command of the root and the specialists.
 */
const stopsWithout = (tool: Tool): string =>
  `\`holyagent-cli ${tool}\` (the agents' search) cannot run`

const miseTools = { rg: "aqua:BurntSushi/ripgrep", fd: "aqua:sharkdp/fd" } as const
const wingetPackages = { rg: "BurntSushi.ripgrep.MSVC", fd: "sharkdp.fd" } as const
const discoveryEnv = {
  MISE_OFFLINE: "1",
  MISE_AUTO_INSTALL: "0",
  MISE_NOT_FOUND_AUTO_INSTALL: "0",
}
const versionNumber = /^\d{1,8}\.\d{1,8}\.\d{1,8}$/
const Inventory = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({
      version: Schema.String,
      install_path: Schema.String,
      installed: Schema.Boolean,
      active: Schema.Boolean,
      requested_version: Schema.optional(Schema.String),
      source: Schema.optional(Schema.Record(Schema.String, Schema.String)),
      sources: Schema.optional(Schema.Array(Schema.Record(Schema.String, Schema.String))),
      symlinked_to: Schema.optional(Schema.String),
      broken: Schema.optional(Schema.Boolean),
      scheduled_for_pruning: Schema.optional(Schema.Boolean),
      prune_after: Schema.optional(Schema.String),
    }),
  ),
)
const Bins = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({ name: Schema.String, path: Schema.String, symlink: Schema.Boolean }),
  ),
)

type Unavailable = "missing" | "path-rejected" | "mise-unverified"

/** A path setup and the search command can both use, or why none was verified. */
export type SearchLookup =
  | { readonly kind: "path" | "mise"; readonly path: string }
  | { readonly kind: Unavailable }

const verifyMiseBin = Effect.fn("verifyMiseSearchBin")(function* (
  env: Env,
  cwd: string,
  platform: NodeJS.Platform,
  installation: string,
  binary: string,
  name: string,
) {
  const fs = yield* fileSystem
  const shell = yield* Shell
  const windows = platform === "win32"
  const api = windows ? win32 : posix
  const normal = (path: string) => comparableToolPath(api, api.normalize(path))
  const absolute = (path: string) =>
    !/\p{Cc}/u.test(path) && (windows ? /^[a-z]:[\\/]/i.test(normal(path)) : api.isAbsolute(path))
  const inside = (root: string, child: string) => {
    const path = api.relative(normal(root), normal(child))
    return path !== ".." && !path.startsWith(`..${api.sep}`) && !api.isAbsolute(path)
  }
  const isNamed = (path: string) =>
    windows ? api.basename(path).toLowerCase() === `${name}.exe` : api.basename(path) === name
  if (
    !absolute(installation) ||
    !absolute(binary) ||
    !inside(installation, binary) ||
    api.relative(normal(installation), normal(binary)) === "" ||
    !isNamed(binary)
  )
    return undefined
  const excluded = toolPathExclusions(
    api,
    cwd,
    { includeCheckout: true, home: homeDirectory(env) },
    fs,
  )
  if (excluded === undefined || excluded.some((path) => inside(path, binary))) return undefined
  const checked = yield* Effect.try(() => ({
    installation: fs.realpathSync(installation),
    binary: fs.realpathSync(binary),
  })).pipe(Effect.option)
  if (Option.isNone(checked)) return undefined
  const resolved = checked.value
  if (
    !absolute(resolved.installation) ||
    !absolute(resolved.binary) ||
    !inside(resolved.installation, resolved.binary) ||
    !isNamed(resolved.binary) ||
    excluded.some((path) => inside(path, resolved.installation) || inside(path, resolved.binary))
  )
    return undefined
  const found = yield* shell.which(name, { directory: api.dirname(resolved.binary) })
  return Option.isSome(found) && api.relative(normal(found.value), normal(resolved.binary)) === ""
    ? resolved.binary
    : undefined
})

const lookupMiseTool = Effect.fn("lookupMiseSearchTool")(function* (
  env: Env,
  cwd: string,
  platform: NodeJS.Platform,
  tool: Tool,
): Effect.fn.Return<SearchLookup, never, Shell> {
  const shell = yield* Shell
  const mise = yield* shell.which("mise", { strict: { cwd, platform, excludeCheckout: true } })
  if (Option.isNone(mise)) return { kind: "missing" }
  const options = { cwd: homeDirectory(env), env: discoveryEnv }
  const identity = miseTools[tool]
  const inventory = yield* shell
    .run(mise.value, ["--no-config", "ls", "--installed", "--json", identity], options)
    .pipe(Effect.timeoutOption("3 seconds"))
  if (
    Option.isNone(inventory) ||
    inventory.value.exitCode !== 0 ||
    inventory.value.stdout.length > 256_000
  )
    return { kind: "mise-unverified" }
  const records = Schema.decodeUnknownOption(Inventory)(inventory.value.stdout, {
    onExcessProperty: "error",
  })
  if (Option.isNone(records)) return { kind: "mise-unverified" }
  if (records.value.length === 0)
    return { kind: inventory.value.stderr.trim() === "" ? "missing" : "mise-unverified" }
  for (const record of records.value.slice(-4).toReversed()) {
    if (!record.installed || record.broken || !versionNumber.test(record.version)) continue
    const output = yield* shell
      .run(
        mise.value,
        ["--no-config", "bin-paths", "--json", `${identity}@${record.version}`],
        options,
      )
      .pipe(Effect.timeoutOption("3 seconds"))
    if (Option.isNone(output) || output.value.exitCode !== 0 || output.value.stdout.length > 64_000)
      continue
    const bins = Schema.decodeUnknownOption(Bins)(output.value.stdout, {
      onExcessProperty: "error",
    })
    if (Option.isNone(bins)) continue
    for (const bin of bins.value.slice(0, 16)) {
      const name = platform === "win32" ? bin.name.toLowerCase().replace(/\.exe$/, "") : bin.name
      if (!SEARCH_TOOLS[tool].commands.includes(name)) continue
      const found = yield* verifyMiseBin(env, cwd, platform, record.install_path, bin.path, name)
      if (found !== undefined) return { kind: "mise", path: found }
    }
  }
  return { kind: "mise-unverified" }
})

/** Resolve the same usable executable for setup, doctor, and agent searches without installing. */
export const lookupSearchTool = Effect.fn("lookupSearchTool")(function* (
  env: Env,
  cwd: string,
  tool: Tool,
  platform = process.platform,
): Effect.fn.Return<SearchLookup, never, Shell> {
  const shell = yield* Shell
  const path = yield* locateTool(tool, cwd, (name, options) =>
    shell.which(name, { ...options, strict: { cwd, platform, excludeCheckout: true } }),
  )
  if (Option.isSome(path)) return { kind: "path", path: path.value }
  const mise = yield* lookupMiseTool(env, cwd, platform, tool)
  if (mise.kind !== "missing") return mise
  for (const name of SEARCH_TOOLS[tool].commands)
    if (Option.isSome(yield* shell.which(name))) return { kind: "path-rejected" }
  return mise
})

/**
 * Finds a search program with `which`, trying the executables of {@link SEARCH_TOOLS} in order.
 * Returns the path of the first one found. Every caller (the search commands, doctor and setup)
 * asks through here, with the strict lookup of the call's working directory: the programs run with
 * arguments the model controls, so PATH is trusted only as far as {@link StrictLookup} allows.
 */
export const locateTool = <E, R>(
  tool: Tool,
  cwd: string,
  which: (command: string, options: WhichOptions) => Effect.Effect<Option.Option<string>, E, R>,
) =>
  Effect.gen(function* () {
    for (const command of SEARCH_TOOLS[tool].commands) {
      const found = yield* which(command, { strict: { cwd } })
      if (Option.isSome(found)) return found
    }
    return Option.none<string>()
  })

/** The next safe action when standalone search is missing or unavailable. */
export const searchToolAdvice = (
  tool: Tool,
  kind: Unavailable,
  platform: NodeJS.Platform = process.platform,
): string => {
  const usePath = platform === "win32" ? `a native ${tool}.exe` : `the ${tool} executable`
  if (kind === "path-rejected")
    return `a PATH entry is not usable from this checkout; put ${usePath} in a trusted absolute directory outside the checkout`
  if (kind === "mise-unverified")
    return `could not verify mise's installed ${miseTools[tool]} executable; put a verified installation on PATH or check mise's installed tools`
  return platform === "win32"
    ? `if installed, put ${usePath} on PATH; otherwise run \`winget install --exact --id ${wingetPackages[tool]} --scope user\`; open a new terminal and rerun setup`
    : installAdvice
}

/** One report line for a search program: where it was found, or why it was not usable. */
export type SearchToolLine = (tool: Tool, found: SearchLookup, platform: NodeJS.Platform) => string

const notFound = (tool: Tool, platform: NodeJS.Platform, kind: Unavailable) =>
  kind === "missing"
    ? `${SEARCH_TOOLS[tool].commands.join(" or ")} not found on PATH or in the installed mise inventory, so ${stopsWithout(tool)}; ${searchToolAdvice(tool, kind, platform)}`
    : `${searchToolAdvice(tool, kind, platform)}; ${stopsWithout(tool)}`

/** Doctor's line: `ok` with the path, else a `~` warning naming what stops and how to install. */
export const doctorToolLine: SearchToolLine = (tool, found, platform) =>
  "path" in found
    ? pass(tool, `${found.path}${found.kind === "mise" ? " (reusing mise)" : ""}`)
    : hint(`${tool}: ${notFound(tool, platform, found.kind)}`)

/** Setup's line: `=` when found, else a `~` hint with the install commands. */
export const setupToolLine: SearchToolLine = (tool, found, platform) =>
  "path" in found
    ? present(`${tool}: ${found.kind === "mise" ? "reusing mise at" : "found at"} ${found.path}`)
    : hint(`${tool}: ${notFound(tool, platform, found.kind)}`)

/**
 * One report line on each search program, formatted by `format` ({@link doctorToolLine} or
 * {@link setupToolLine}), looked up for a call in `cwd`. A missing program is no failure, since only
 * the search commands depend on it, and nothing is installed here: the programs belong to the
 * system's package manager.
 */
export const searchToolLines = (
  env: Env,
  cwd: string,
  format: SearchToolLine,
  platform = process.platform,
) =>
  Effect.forEach(
    TOOLS,
    (tool) =>
      lookupSearchTool(env, cwd, tool, platform).pipe(
        Effect.map((found) => format(tool, found, platform)),
      ),
    { concurrency: 2 },
  )
