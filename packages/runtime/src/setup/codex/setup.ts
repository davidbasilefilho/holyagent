import { randomUUID } from "node:crypto"
import {
  chmod,
  chown,
  link as linkFile,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import {
  basename,
  dirname,
  isAbsolute,
  join,
  posix,
  relative,
  resolve,
  sep,
  win32,
} from "node:path"

import {
  globMatch,
  importBunFfi,
  parseToml as parseTomlText,
  semverOrder,
  sha256Hex,
} from "@holyagent/core/platform/index.ts"
import {
  type Env,
  firstNonEmpty,
  homeDirectory,
  nativeEnvValue,
  nativeUserHome,
} from "@holyagent/core/setup/environment.ts"
import { reportSetupActivity, withSetupPhase } from "@holyagent/core/setup/progress.ts"
import type { ManagedSetupConflict } from "@holyagent/core/setup/report.ts"
import { Shell } from "@holyagent/core/setup/shell.ts"
import { Effect, Option, Schema } from "effect"

import {
  type CodexAsset,
  CODEX_ASSET_VERSION,
  CODEX_MARKETPLACE,
  CODEX_PLUGIN,
  CODEX_REPLACED_PROFILES,
  codexHolyAgentOnlyMarketplaceFiles,
  codexMarketplaceFiles,
  codexTwoCategoryMarketplaceFiles,
} from "./assets.ts"
import {
  auditableCodexQuestionConfig,
  CODEX_STARTUP_MARKETPLACE,
  codexStartupFiles,
  legacyDirectCodexStartupConfig,
  StartupStageError,
} from "./startup.ts"

const Receipt = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.Literal(1),
    files: Schema.Record(Schema.String, Schema.String),
    preserveDelegation: Schema.optional(Schema.Literal(true)),
  }),
)
const MarketplaceResult = Schema.Struct({ marketplaceName: Schema.Literal(CODEX_MARKETPLACE) })
const PluginResult = Schema.Struct({
  pluginId: Schema.Literal(CODEX_PLUGIN),
  version: Schema.String,
})
const PluginList = Schema.Struct({
  installed: Schema.Array(
    Schema.Struct({
      pluginId: Schema.String,
      version: Schema.String,
      enabled: Schema.Boolean,
    }),
  ),
})
const receiptFile = join("holyagent", "setup-v1.json")
const delegationLock = join("holyagent", ".delegation-migration.lock")
const digest = (content: string) => sha256Hex(content)
// The last shipped three-skill payload, not the source of any current skill. These pins let an
// unreceipted profile adopt only byte-identical earlier assets, without carrying a second catalog.
const legacySkillDigests = new Map(
  Object.entries({
    "skills/holyagent-workflow/SKILL.md":
      "4b28cbd8e983e775912863308c7bad5312b1e8a7020515256ace6e3f21dd84a7",
    "skills/hillclimb-iteration/SKILL.md":
      "a73179371cd89d1e91f5c71606dea457d1cc2da9d9979551fbfc98e929b6c36d",
    "skills/instruction-writing/SKILL.md":
      "b57da710c2750a24b3ee3d458722b2aea4b6e3878b46d31d48355050d9688304",
  }).map(([path, hash]) => [join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent", path), hash]),
)
// Each retired skill with the digests it shipped under: an installed copy is removed only while it
// still matches one of them and its receipt entry. These names are not dead code: a profile that an
// earlier release provisioned still holds those files, and the digests are what prove they are
// HolyAgent's and unedited, so the migration may remove them and nothing else.
const retiredSkillDigests = {
  // Shipped by the development versions of 0.5.1 only.
  "asking-questions": [
    "978338ed36a83a077aa28283ad4b2f289c483d88a53de7d1aca3056b09d1529f",
    "cd34d84f705d281e503eaa4d408d10c897d5785acf794a1e31788dcbb274b5d4",
    "0df501f2eaf2ae1846f84acfc0dde6c8302043af1fdec2308d717f281877f679",
    "4e155facb42c18237a6927803484e5e017a23eb8466afc3994e33c3e27fdbc89",
    "fe9a6ca625963303f23f85cb4953a3a77dd00427b79f84f1d78ebeb86bc9995e",
    "b5a6e225468666dbc6c9e30cd051daa22ccdf0aa857ec1727c44b41a2a56e5a2",
  ],
  "ci-watch": ["3962c6e010a50dbe8f9744512a0de13178f8f685ff5ab4d1163e240723870473"],
  "hillclimb-iteration": ["a73179371cd89d1e91f5c71606dea457d1cc2da9d9979551fbfc98e929b6c36d"],
  "holyagent-workflow": [
    "4b28cbd8e983e775912863308c7bad5312b1e8a7020515256ace6e3f21dd84a7",
    "1c6ba40af66ed10b527fd236c236f6b723ae1f60ab71897a49763a4e44120f56",
  ],
  // The stable releases 0.4.0 to 0.5.0, and a development version of 0.4.5.
  "user-busy": [
    "17c01a5f410c94952db06972f1e67c8b044ed7b6342823514b0041169960e95b",
    "db2fb28ba24837b0286ae18cefa72f56a8b409bc85af58aeeab3942df53cc0a5",
    "a52b33e1b9a077cdc87c17c5799f0c95290fe9283bbb013f5db8a83626ff5cb4",
    "7d7bc93109364ae5f961fb895cde38e4d10556212f27c09004de6dad3297c62d",
  ],
} as const satisfies Record<string, ReadonlyArray<string>>
const pluginsRoot = join(CODEX_STARTUP_MARKETPLACE, "plugins")
const inPlugins = (plugins: ReadonlyArray<string>, skills: ReadonlyArray<string>) =>
  plugins.flatMap((plugin) => skills.map((skill) => join(pluginsRoot, plugin, "skills", skill)))
const pluginOf = (path: string) => relative(pluginsRoot, path).split(sep)[0]
// How the marketplace of 0.5.1 differs from the one shipped now, so that setup recognizes it as
// HolyAgent's when a profile moves to another folder.
const since051 = {
  added: [
    ...inPlugins(["holyagent", "delivery"], [join("delivery", "SKILL.md")]),
    ...inPlugins(["holyagent"], [join("documentation-lookup", "SKILL.md")]),
    ...inPlugins(
      ["holyagent", "design"],
      [
        join("common-design", "SKILL.md"),
        join("gui-design", "SKILL.md"),
        ...["desktop", "mobile", "web"].map((platform) =>
          join("gui-design", "references", `${platform}.md`),
        ),
      ],
    ),
  ],
  dropped: [
    ...inPlugins(
      ["holyagent", "delivery"],
      [join("babysit", "SKILL.md"), join("version-control", "SKILL.md")],
    ),
    ...inPlugins(
      ["holyagent", "design"],
      ["desktop", "mobile", "web"].map((platform) => join(`${platform}-design`, "SKILL.md")),
    ),
    ...inPlugins(
      ["holyagent"],
      ["changes", "debugging", "instruction-text", "library-documentation", "research"].map(
        (guide) => join("methods", "references", `${guide}.md`),
      ),
    ),
  ],
}
const fail = (detail: string) => new StartupStageError({ detail })
const installCodex =
  "If Codex is already installed, put it on PATH. For a new installation, use the official stable release with `npm install -g @openai/codex@latest`, then rerun setup."
const updateCodex =
  "Check the official release with `npm view @openai/codex@latest version --registry=https://registry.npmjs.org/`. Update through your existing installation channel only if the release is stable and newer than your installed copy."
const managedCodexUnavailable =
  "Use the platform-provided CLI. Do not install or update Codex inside a managed environment."
const startCodex = (home: string, alternate: boolean) => {
  const prompt = "Restart Codex to use the settings in this profile."
  const note = " Setup does not start or change a session."
  if (!alternate) return prompt + note
  // A copied command must still mean the same path after terminal sanitization.
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u2018\u2019]/u.test(home))
    return `${prompt} Set CODEX_HOME to the reported Codex home in your shell if needed, then run codex.${note}`
  const windows = process.platform === "win32"
  const command = windows
    ? `$env:CODEX_HOME = '${home.replaceAll("'", "''")}'; codex`
    : `CODEX_HOME='${home.replaceAll("'", "'\\''")}' codex`
  return `${prompt}${note} To select this profile explicitly, ${windows ? "PowerShell" : "Shell"} command: ${command}`
}
const codexVersion = /^codex-cli (\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)\s*$/m
// The oldest release with an audited behavioral result for the experimental native delegation
// mode, not an installation requirement. Plugin API capability alone cannot establish enforcement
// of the native depth limit, so older and prerelease builds stay out; newer stable ones are kept.
const verifiedRootOnlyRelease = "0.172.0"
const verifiedRootOnly = (release: string | undefined): boolean =>
  release !== undefined &&
  !release.includes("-") &&
  semverOrder(release, verifiedRootOnlyRelease) >= 0
const nativeQueries = [
  { path: ["plugin", "marketplace", "add"], flags: ["json"] },
  { path: ["plugin", "add"], flags: ["json"] },
  { path: ["plugin", "list"], flags: ["json", "marketplace"] },
] as const

/** Codex's startup profile when no explicit setup target is selected. */
export const defaultCodexHome = (env: Env, cwd: string): string =>
  resolve(
    cwd,
    firstNonEmpty(nativeEnvValue(env, "CODEX_HOME")) ?? join(nativeUserHome(env), ".codex"),
  )

/** Inputs for explicit or reviewed public Codex setup. */
export interface CodexSetupOptions {
  readonly home: string
  readonly dryRun: boolean
  readonly catalog?: string
  readonly version?: string
  readonly expectedPlan?: string
  readonly managedCloud?: boolean
  /** Internal TUI resolution for receipt-backed instruction edits. */
  readonly managedInstructions?: "review" | "replace"
  /** Explicit review choice for proven legacy keys only. */
  readonly repairDelegation?: true
  /** Explicit public opt-in to the same narrowly scoped repair without a TUI. */
  readonly force?: true
  /** Explicit TUI decision to replace a preexisting root instruction file. */
  readonly replaceRootInstructions?: true
  /** Print a launch override only for a different explicitly selected profile. */
  readonly alternateProfile?: boolean
}

const io = <A>(path: string, perform: () => Promise<A>) =>
  Effect.tryPromise({ try: perform, catch: (cause) => fail(`${path}: ${String(cause)}`) })

const statOptional = (path: string) =>
  Effect.tryPromise({ try: () => lstat(path), catch: (cause) => cause }).pipe(
    Effect.catch((cause) =>
      typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT"
        ? Effect.succeed(undefined)
        : Effect.fail(fail(`${path}: ${String(cause)}`)),
    ),
  )

const canonicalProfile = Effect.fn("canonicalCodexSetupProfile")(function* (candidate: string) {
  const target = resolve(candidate)
  const root = yield* statOptional(target)
  if (root !== undefined && !root.isDirectory())
    return yield* fail(`Not a real profile directory: ${target}`)
  let ancestor = target
  const suffix: string[] = []
  while ((yield* statOptional(ancestor)) === undefined) {
    suffix.unshift(basename(ancestor))
    ancestor = dirname(ancestor)
  }
  return join(yield* io(ancestor, () => realpath(ancestor)), ...suffix)
})

const inside = Effect.fn("codexSetupPath")(function* (home: string, relativePath: string) {
  let path = home
  const root = yield* statOptional(home)
  if (root !== undefined && !root.isDirectory())
    return yield* fail(`Not a real profile directory: ${home}`)
  const pieces = relativePath.split(/[\\/]/)
  if (pieces.some((piece) => piece === "" || piece === "." || piece === ".."))
    return yield* fail(`Invalid relative profile path: ${relativePath}`)
  for (const [i, piece] of pieces.entries()) {
    path = join(path, piece)
    const entry = yield* statOptional(path)
    if (
      entry !== undefined &&
      (entry.isSymbolicLink() || (i < pieces.length - 1 && !entry.isDirectory()))
    )
      return yield* fail(`Not a real profile path: ${path}`)
  }
  return path
})

const read = Effect.fn("codexSetupRead")(function* (home: string, entry: string) {
  const file = yield* inside(home, entry)
  const stat = yield* statOptional(file)
  if (stat === undefined) return undefined
  if (!stat.isFile()) return yield* fail(`Not a regular profile file: ${file}`)
  return yield* io(file, () => readFile(file, "utf8"))
})

const checkPluginTree = Effect.fn("checkCodexPluginTree")(function* (
  home: string,
  root: string,
  expected: ReadonlyArray<CodexAsset>,
  complete: boolean,
) {
  const allowed = new Set(expected.map(({ path }) => path))
  const directories = new Set([root])
  for (const { path } of expected)
    for (let parent = dirname(path); parent !== root; parent = dirname(parent))
      directories.add(parent)
  for (const directory of directories) {
    const absolute = yield* inside(home, directory)
    const stat = yield* statOptional(absolute)
    if (stat === undefined && !complete) continue
    if (stat === undefined || !stat.isDirectory())
      return yield* fail(`Missing or invalid Codex plugin directory: ${absolute}`)
    const names = yield* io(absolute, () => readdir(absolute))
    for (const name of names) {
      const file = join(directory, name)
      if (!allowed.has(file) && !directories.has(file))
        return yield* fail(`Kept unowned entry in Codex plugin: ${join(home, file)}`)
    }
  }
  if (complete) {
    for (const { path, content } of expected)
      if ((yield* read(home, path)) !== content)
        return yield* fail(`Kept modified Codex plugin cache: ${join(home, path)}`)
  }
})

const record = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {}

const parseToml = (content: string) =>
  Effect.tryPromise({
    try: () => parseTomlText(content).then(record),
    catch: () => fail("Invalid Codex config.toml; left it unchanged"),
  })

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const localMarketplacePath = (path: string, platform: NodeJS.Platform): string | undefined => {
  if (/[\p{Cc}]/u.test(path)) return undefined
  // Never collapse parent segments before filesystem lookup. A junction or symlink can give
  // those segments different meaning from lexical normalization.
  if (
    path.split(platform === "win32" ? /[\\/]/ : "/").some((part) => part === "." || part === "..")
  )
    return undefined
  if (platform !== "win32") return posix.isAbsolute(path) ? posix.normalize(path) : undefined
  const extended = path.startsWith("\\\\?\\")
  if (extended && (path.includes("/") || path.slice(4).includes("\\\\"))) return undefined
  const drivePath = extended ? path.slice(4) : path.replaceAll("/", "\\")
  if (!/^[a-z]:\\/i.test(drivePath)) return undefined
  if (
    drivePath
      .slice(3)
      .split("\\")
      .some((part) => /[<>:"|?*]|[. ]$/u.test(part))
  )
    return undefined
  return win32.normalize(drivePath)
}

/** Compare local Win32 path spellings, including the extended prefix native Codex writes. */
export const sameCodexMarketplacePath = (
  first: string,
  second: string,
  platform: NodeJS.Platform = process.platform,
): boolean => {
  const a = localMarketplacePath(first, platform)
  const b = localMarketplacePath(second, platform)
  if (a === undefined || b === undefined) return false
  return platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b
}

const resolvedLocalPath = (path: string) =>
  io(path, () => realpath(path)).pipe(
    Effect.map((actual) => localMarketplacePath(actual, process.platform)),
    Effect.orElseSucceed(() => undefined),
  )

const sameResolvedMarketplace = Effect.fn("sameResolvedCodexMarketplace")(function* (
  left: string,
  right: string,
) {
  if (left === right) return true
  if (process.platform !== "win32" || !sameCodexMarketplacePath(left, right)) return false
  const a = yield* statOptional(left)
  const b = yield* statOptional(right)
  // NTFS can have case-sensitive directories. Only accept a casing alias when both spellings
  // resolve to the very same existing directory, not just the same lowercased string.
  return (
    a !== undefined &&
    b !== undefined &&
    a.isDirectory() &&
    b.isDirectory() &&
    a.ino > 0 &&
    a.ino === b.ino &&
    a.dev === b.dev
  )
})

const receiptFor = (content: string) =>
  Schema.decodeUnknownEffect(Receipt, { onExcessProperty: "error" })(content).pipe(
    Effect.mapError(() => fail("Invalid HolyAgent Codex setup receipt; no files changed")),
  )

/**
 * The end of a receipt key that holds the digest a run was about to write to that path. Setup
 * records these before it writes and drops them once every step has passed, so a run that fails or
 * is stopped leaves a receipt that covers each file in its old text and in its new one.
 */
const pendingWrite = "#pending"

// The receipt with each write of an unfinished run settled by the file that is there: the new digest
// where that text was written, and else the one from before. A path with no digest from before keeps
// the new one, which a file someone else put there does not match, so it is named and never taken.
const settledReceipt = Effect.fn("settleCodexSetupReceipt")(function* (
  home: string,
  receipt: typeof Receipt.Type,
) {
  const entries = Object.entries(receipt.files)
  const pending = entries.filter(([key]) => key.endsWith(pendingWrite))
  if (pending.length === 0) return receipt
  const files = Object.fromEntries(entries.filter(([key]) => !key.endsWith(pendingWrite)))
  const blockWrite = receipt.files[rootBlockReceipt + pendingWrite]
  for (const [key, next] of pending) {
    const path = key.slice(0, -pendingWrite.length)
    if (path === rootBlockReceipt) continue
    const current = yield* read(home, path)
    const root = path === "AGENTS.md"
    const written =
      current !== undefined &&
      (digest(current) === next ||
        (root &&
          blockWrite !== undefined &&
          digest(withoutRootBlock(current)?.block ?? "") === blockWrite))
    if (!written && files[path] !== undefined) continue
    files[path] = next
    if (!root) continue
    if (blockWrite === undefined) delete files[rootBlockReceipt]
    else files[rootBlockReceipt] = blockWrite
  }
  return { ...receipt, files }
})

// Read the actual prior profile, not a similarly named manifest in an arbitrary folder.
const priorMarketplaceProof = Effect.fn("priorCodexMarketplaceProof")(function* (market: string) {
  const oldHome = dirname(dirname(market))
  const expected = join(oldHome, CODEX_STARTUP_MARKETPLACE)
  if (!sameCodexMarketplacePath(expected, market)) return
  const prior = yield* resolvedLocalPath(yield* inside(oldHome, CODEX_STARTUP_MARKETPLACE))
  if (prior === undefined || !(yield* sameResolvedMarketplace(market, prior))) return
  const snapshot = yield* read(oldHome, receiptFile)
  if (snapshot === undefined) return
  const receipt = yield* settledReceipt(oldHome, yield* receiptFor(snapshot))
  const pluginRoot = join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent")
  const priorHillclimb = join(pluginRoot, "skills", "hillclimb-iteration", "SKILL.md")
  const legacySkill = { path: priorHillclimb, content: "" }
  // The workflow skill is retired: the layouts that shipped it name it without its content.
  const retiredWorkflow = {
    path: join(pluginRoot, "skills", "holyagent-workflow", "SKILL.md"),
    content: "",
  }
  // Known older catalog layouts, for the marketplace as it ships now, as the first dev builds
  // shipped it (two standalone plugins) and as releases before the standalone plugins shipped it.
  // Never treat a similarly named marketplace or unknown sibling as owned. Each matching receipt
  // below still has to name and hash every file in the layout.
  const layoutsOf = (files: ReadonlyArray<CodexAsset>) => {
    const current = files.map(({ path, content }) => ({
      path: join(CODEX_STARTUP_MARKETPLACE, path),
      content,
    }))
    const core = current.slice(0, 2)
    const legacy = [
      ...core,
      ...current.slice(2).filter(({ path }) => legacySkillDigests.has(path)),
      retiredWorkflow,
      legacySkill,
    ]
    const previousWay = [
      ...core,
      ...["babysit", "hillclimb", "instruction-writing"].map((name) => ({
        path: join(pluginRoot, "skills", name, "SKILL.md"),
        content: "",
      })),
      retiredWorkflow,
    ]
    const of051 = [
      ...current.filter(({ path }) => !since051.added.includes(path)),
      ...since051.dropped
        // A layout from before the standalone plugins never held their copies.
        .filter((path) => current.some((file) => pluginOf(file.path) === pluginOf(path)))
        .map((path) => ({ path, content: "" })),
    ]
    return [
      current,
      [...current, retiredWorkflow],
      of051,
      [...of051, retiredWorkflow],
      legacy,
      previousWay,
    ]
  }
  // Normalize only for counting records; the ownership check uses each exact native key.
  const recordedPaths = Object.keys(receipt.files).filter((path) =>
    path.replaceAll("\\", "/").startsWith(`${CODEX_STARTUP_MARKETPLACE}/`),
  )
  // The marketplace manifest tells the two marketplaces apart: their older layouts name the same
  // files, so the layout counts only when the manifest on disk is the one it ships.
  const named = [
    ...layoutsOf(codexMarketplaceFiles()),
    ...layoutsOf(codexTwoCategoryMarketplaceFiles()).slice(0, 4),
    ...layoutsOf(codexHolyAgentOnlyMarketplaceFiles()),
  ].filter(
    (layout) =>
      recordedPaths.length === layout.length &&
      layout.every(({ path }) => Object.hasOwn(receipt.files, path)),
  )
  let installed: (typeof named)[number] | undefined
  for (const layout of named) {
    const catalog = layout[0]
    if (catalog !== undefined && (yield* read(oldHome, catalog.path)) === catalog.content) {
      installed = layout
      break
    }
  }
  if (installed === undefined) return
  // Only the HolyAgent plugin's tree is checked: the standalone plugins are marketplace files
  // that the receipt covers file by file.
  yield* checkPluginTree(
    oldHome,
    pluginRoot,
    installed.slice(1).filter(({ path }) => path.startsWith(`${pluginRoot}${sep}`)),
    false,
  )
  // A retired skill is owned only while its recorded digest is one it shipped under.
  const retiredAt = new Map<string, keyof typeof retiredSkillDigests>([
    [priorHillclimb, "hillclimb-iteration"],
    [retiredWorkflow.path, "holyagent-workflow"],
  ])
  for (const { path } of installed) {
    const file = yield* read(oldHome, path)
    const retired = retiredAt.get(path)
    if (
      file === undefined ||
      !Object.hasOwn(receipt.files, path) ||
      digest(file) !== receipt.files[path] ||
      (retired !== undefined &&
        !retiredSkillDigests[retired].some((shipped) => receipt.files[path] === shipped))
    )
      return
  }
  return digest(snapshot)
})

const marketplaceConflict = (source: unknown) => {
  const local =
    typeof source === "string" ? localMarketplacePath(source, process.platform) : undefined
  return fail(
    `Codex already has a different marketplace named ${CODEX_MARKETPLACE}${local === undefined ? "" : ` at ${local}`}; kept it unchanged. Use a separate --codex-home, or restore the original HolyAgent marketplace and review again.`,
  )
}

const marketplaceLink = Effect.fn("planCodexMarketplaceLink")(function* (
  registered: Readonly<Record<string, unknown>>,
  target: string,
) {
  if (Object.keys(registered).length === 0) return { kind: "add" } as const
  const source = registered.source
  if (registered.source_type !== "local" || typeof source !== "string")
    return yield* marketplaceConflict(source)
  const clean = localMarketplacePath(source, process.platform)
  if (clean === undefined) return yield* marketplaceConflict(source)
  if (clean === localMarketplacePath(target, process.platform)) return { kind: "keep" } as const
  const actual = yield* resolvedLocalPath(clean)
  const destination = yield* resolvedLocalPath(target)
  if (
    actual !== undefined &&
    destination !== undefined &&
    (yield* sameResolvedMarketplace(actual, destination))
  )
    return { kind: "keep" } as const
  if (actual === undefined) return yield* marketplaceConflict(source)
  const proof = yield* priorMarketplaceProof(actual).pipe(Effect.orElseSucceed(() => undefined))
  if (proof === undefined) return yield* marketplaceConflict(source)
  return { kind: "relink", source, actual, proof } as const
})

// Codex writes this standalone table. Patch only its source and verify the parsed result before
// writing. Other TOML representations are left untouched instead of being reserialized.
const marketplaceHeader =
  /^[ \t]*\[[ \t]*(?:marketplaces|"marketplaces"|'marketplaces')[ \t]*\.[ \t]*(?:holyagent-local|"holyagent-local"|'holyagent-local')[ \t]*\][ \t]*(?:#[^\r\n]*)?\r?$/gm
const sourceLine =
  /^([ \t]*(?:source|"source"|'source')[ \t]*=[ \t]*)(?:"(?:[^"\\\r\n]|\\.)*"|'[^'\r\n]*')([ \t]*(?:#[^\r\n]*)?\r?)$/gm

const relinkMarketplaceConfig = Effect.fn("relinkCodexMarketplaceConfig")(function* (
  text: string,
  settings: Readonly<Record<string, unknown>>,
  target: string,
) {
  const headers = [...text.matchAll(marketplaceHeader)]
  const header = headers.length === 1 ? headers[0] : undefined
  const unsupported = fail(
    `Kept ${CODEX_MARKETPLACE} unchanged because the registered source cannot be safely updated in this config.toml format. Use a separate --codex-home.`,
  )
  if (header?.index === undefined) return yield* unsupported
  const start = header.index + header[0].length
  const remaining = text.slice(start)
  const nextHeader = remaining.search(/^[ \t]*\[/m)
  const section = nextHeader === -1 ? remaining : remaining.slice(0, nextHeader)
  if ([...section.matchAll(sourceLine)].length !== 1) return yield* unsupported
  const replaced = section.replace(
    sourceLine,
    (_, prefix: string, tail: string) => `${prefix}${JSON.stringify(target)}${tail}`,
  )
  const next = text.slice(0, start) + replaced + remaining.slice(section.length)
  const marketplaces = record(settings.marketplaces)
  const expected = {
    ...settings,
    marketplaces: {
      ...marketplaces,
      [CODEX_MARKETPLACE]: { ...record(marketplaces[CODEX_MARKETPLACE]), source: target },
    },
  }
  if (!same(yield* parseToml(next), expected)) return yield* unsupported
  return next
})

const rootBlockReceipt = "AGENTS.md#holyagent-block"
const rootBlockStart = "<!-- holyagent:managed-root:start -->"
const rootBlockEnd = "<!-- holyagent:managed-root:end -->"

// Keep user bytes outside the marked block. An edited or malformed block is left alone.
const keepRootInstructions = (before: string, content: string, oldDigest: string | undefined) => {
  const newline = before.includes("\r\n") ? "\r\n" : "\n"
  const block = [
    rootBlockStart,
    content.trimEnd().replaceAll(/\r?\n/g, newline),
    rootBlockEnd,
  ].join(newline)
  const start = before.indexOf(rootBlockStart)
  const end = before.indexOf(rootBlockEnd)
  if (start < 0 && end < 0)
    return {
      text: before + (before.endsWith(newline) ? newline : newline + newline) + block + newline,
      blockDigest: digest(block),
    }
  const stop = end + rootBlockEnd.length
  if (
    start < 0 ||
    end <= start ||
    before.lastIndexOf(rootBlockStart) !== start ||
    before.lastIndexOf(rootBlockEnd) !== end ||
    (oldDigest !== digest(before.slice(start, stop)) && before.slice(start, stop) !== block)
  )
    return { text: before }
  return { text: before.slice(0, start) + block + before.slice(stop), blockDigest: digest(block) }
}

const developerLine = /^developer_instructions = "(?:[^"\\\r\n]|\\.)*"$/m

const ownedInstruction = (asset: CodexAsset, before: string): boolean => {
  if (asset.path === "AGENTS.md") return true
  const line = asset.content.match(developerLine)?.[0]
  return (
    asset.path.startsWith("agents/holyagent-") &&
    asset.path.endsWith(".toml") &&
    line !== undefined &&
    before.replace(developerLine, () => line) === asset.content
  )
}

const rootOnlyDifferences = (
  current: Readonly<Record<string, unknown>>,
  wanted: Readonly<Record<string, unknown>>,
) => {
  const agents = record(current.agents)
  const wantedAgents = record(wanted.agents)
  const features = record(current.features)
  const foundV2 = record(features.multi_agent_v2)
  const wantedV2 = record(record(wanted.features).multi_agent_v2)
  return [
    ...(agents.enabled !== wantedAgents.enabled ? ["agents.enabled"] : []),
    ...(agents.max_depth !== wantedAgents.max_depth ? ["agents.max_depth"] : []),
    ...(features.multi_agent === false ? ["features.multi_agent"] : []),
    ...(features.collab === false ? ["features.collab"] : []),
    ...(foundV2.enabled !== wantedV2.enabled ? ["features.multi_agent_v2.enabled"] : []),
    ...(foundV2.disable_native_tools !== wantedV2.disable_native_tools
      ? ["features.multi_agent_v2.disable_native_tools"]
      : []),
    ...(!same(current.model_catalog_json, wanted.model_catalog_json) ? ["model_catalog_json"] : []),
    ...(wantedAgents.enabled === true &&
    !same(
      record(features.code_mode).direct_only_tool_namespaces,
      record(record(wanted.features).code_mode).direct_only_tool_namespaces,
    )
      ? ["features.code_mode.direct_only_tool_namespaces"]
      : []),
  ]
}

const checkRootOnlyPolicy = Effect.fn("checkCodexSetupPolicy")(function* (
  current: Readonly<Record<string, unknown>>,
  wanted: Readonly<Record<string, unknown>>,
) {
  if (rootOnlyDifferences(current, wanted).length > 0)
    return yield* fail(
      "Existing Codex delegation settings do not match the requested root-only mode. Nothing was written. Review Codex setup in a terminal to keep the existing policy, or provide its original catalog.",
    )
})

// In rust-v0.172.0 model metadata can select V2 even with its feature flag false. Conversely,
// explicitly enabling V2 can override agents.enabled=false. Neither is safe to infer from a single
// flag. Only remove the two exact historical lines from positive, receipt-backed ownership.
const explicitDelegationRestriction = (settings: Readonly<Record<string, unknown>>) => {
  const agents = record(settings.agents)
  const features = record(settings.features)
  return (
    agents.enabled === false ||
    features.multi_agent === false ||
    features.collab === false ||
    record(features.multi_agent_v2).disable_native_tools === true
  )
}

const managedDelegationEdit = Effect.fn("planLegacyCodexDelegationMigration")(function* (
  before: string,
  settings: Readonly<Record<string, unknown>>,
) {
  const features = record(settings.features)
  // A separate choice can have different semantics from the generated hard opt-out. Do not
  // remove the latter if that would make an independently stated preference less effective.
  if (
    features.multi_agent === false ||
    features.collab === false ||
    typeof settings.model_catalog_json === "string" ||
    typeof settings.profile === "string"
  )
    return
  for (const newline of ["\n", "\r\n"]) {
    const prefix = legacyDirectCodexStartupConfig.replaceAll("\n", newline)
    if (!before.startsWith(prefix)) continue
    const patchedPrefix = prefix
      .replace(`enabled = false${newline}`, "")
      .replace(`multi_agent_v2 = false${newline}`, "")
    const next = patchedPrefix + before.slice(prefix.length)
    const { enabled: _enabled, ...keptAgents } = record(settings.agents)
    const { multi_agent_v2: _v2, ...keptFeatures } = features
    if (same(yield* parseToml(next), { ...settings, agents: keptAgents, features: keptFeatures }))
      return next
  }
})

/** The variable the profile sets for the commands Codex runs, which names the host to the CLI. */
const hostVariable = "HOLYAGENT_HOST"

/** What setup does about {@link hostVariable} in a profile's `config.toml`. */
export type CodexHostPlan =
  /** The profile already sets it to `codex`. */
  | { readonly kind: "present" }
  /** Setup appends one `[shell_environment_policy.set]` table; `next` is the whole new file. */
  | { readonly kind: "append"; readonly next: string }
  /** The profile's own settings stand: `reason` says why the table is not added. */
  | { readonly kind: "kept"; readonly reason: string }

/**
 * Plans how `config.toml` makes `HOLYAGENT_HOST=codex` visible to the commands Codex runs. Codex's
 * `[shell_environment_policy]` table has a `set` map of variables that Codex adds to the
 * environment of every command it spawns, after its own excludes and before `include_only` filters
 * the result (`ShellEnvironmentPolicyToml` in `codex-rs/config/src/shell_environment_policy.rs` and
 * `populate_env` in `codex-rs/protocol/src/shell_environment.rs`). Setup appends the one table at
 * the end of the file, leaving every earlier byte as it is, and keeps the profile unchanged when it
 * already sets the variable to another value, filters the environment with an `include_only` list
 * that would hide it, or has a `shell_environment_policy` that an appended table cannot extend. The
 * parsed result is checked against the settings plus the one entry, as for the marketplace relink.
 */
export const planCodexHost = Effect.fn("planCodexHostAnnouncement")(function* (before: string) {
  const settings = yield* parseToml(before)
  const policy = record(settings.shell_environment_policy)
  const set = record(policy.set)
  const current = set[hostVariable]
  if (current === "codex") return { kind: "present" } as const satisfies CodexHostPlan
  if (current !== undefined)
    return {
      kind: "kept",
      reason: `shell_environment_policy.set already gives ${hostVariable} another value`,
    } as const satisfies CodexHostPlan
  const included: ReadonlyArray<unknown> = Array.isArray(policy.include_only)
    ? policy.include_only
    : []
  // Codex matches the patterns case-insensitively.
  const visible = included.some(
    (pattern) =>
      typeof pattern === "string" && globMatch(pattern.toLowerCase(), hostVariable.toLowerCase()),
  )
  if (included.length > 0 && !visible)
    return {
      kind: "kept",
      reason: `shell_environment_policy.include_only would hide ${hostVariable}`,
    } as const satisfies CodexHostPlan
  const newline = before.includes("\r\n") ? "\r\n" : "\n"
  const separator = before === "" ? "" : before.endsWith("\n") ? newline : `${newline}${newline}`
  const next = `${before}${separator}[shell_environment_policy.set]${newline}${hostVariable} = "codex"${newline}`
  const expected = {
    ...settings,
    shell_environment_policy: { ...policy, set: { ...set, [hostVariable]: "codex" } },
  }
  const parsed = yield* Effect.result(parseToml(next))
  return parsed._tag === "Success" && same(parsed.success, expected)
    ? ({ kind: "append", next } as const satisfies CodexHostPlan)
    : ({
        kind: "kept",
        reason: "shell_environment_policy cannot be extended safely in this config.toml format",
      } as const satisfies CodexHostPlan)
})

const replaceWindowsConfig = Effect.fn("replaceWindowsCodexConfig")(function* (
  path: string,
  staged: string,
  backup: string,
  content: string,
  stillExpected: Effect.Effect<boolean, StartupStageError>,
  created: () => void,
) {
  if (process.arch !== "x64" && process.arch !== "arm64") return false
  const ffi = yield* Effect.tryPromise(() => importBunFfi()).pipe(Effect.option)
  if (Option.isNone(ffi)) return false
  const { dlopen, FFIType, ptr } = ffi.value
  const utf16 = (entry: string) => Buffer.from(win32.toNamespacedPath(entry) + "\0", "utf16le")
  const originalPath = utf16(path)
  const stagePath = utf16(staged)
  const backupPath = utf16(backup)
  const guarded = Effect.gen(function* () {
    const { symbols: kernel } = yield* Effect.acquireRelease(
      Effect.try(() =>
        dlopen("kernel32.dll", {
          CreateFileW: {
            args: [
              FFIType.ptr,
              FFIType.u32,
              FFIType.u32,
              FFIType.ptr,
              FFIType.u32,
              FFIType.u32,
              FFIType.ptr,
            ],
            returns: FFIType.u64,
          },
          WriteFile: {
            args: [FFIType.u64, FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.ptr],
            returns: FFIType.i32,
          },
          ReadFile: {
            args: [FFIType.u64, FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.ptr],
            returns: FFIType.i32,
          },
          FlushFileBuffers: { args: [FFIType.u64], returns: FFIType.i32 },
          CloseHandle: { args: [FFIType.u64], returns: FFIType.i32 },
          GetFileAttributesW: { args: [FFIType.ptr], returns: FFIType.u32 },
          GetFileInformationByHandle: { args: [FFIType.u64, FFIType.ptr], returns: FFIType.i32 },
          ReplaceFileW: {
            args: [FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.ptr],
            returns: FFIType.i32,
          },
        }),
      ),
      (library) => Effect.sync(() => library.close()),
    )
    const { symbols: security } = yield* Effect.acquireRelease(
      Effect.try(() =>
        dlopen("advapi32.dll", {
          GetKernelObjectSecurity: {
            args: [FFIType.u64, FFIType.u32, FFIType.ptr, FFIType.u32, FFIType.ptr],
            returns: FFIType.i32,
          },
        }),
      ),
      (library) => Effect.sync(() => library.close()),
    )
    const information = 0x15 // OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION | LABEL_SECURITY_INFORMATION
    const access = (
      query: (
        buffer: ReturnType<typeof ptr> | null,
        size: number,
        needed: ReturnType<typeof ptr>,
      ) => number,
    ) => {
      const length = new Uint32Array(1)
      query(null, 0, ptr(length))
      const size = length[0] ?? 0
      if (size < 20 || size > 128 * 1024) return
      const descriptor = Buffer.alloc(size)
      if (query(ptr(descriptor), size, ptr(length)) === 0) return
      const control = descriptor.readUInt16LE(2)
      // Self-relative, with an owner and a non-null DACL. Leave specially labeled files alone.
      const ownerAt = descriptor.readUInt32LE(4)
      const daclAt = descriptor.readUInt32LE(16)
      if (
        (control & 0x8004) !== 0x8004 ||
        descriptor.readUInt32LE(12) !== 0 ||
        ownerAt < 20 ||
        ownerAt + 8 > size ||
        daclAt < 20 ||
        daclAt + 8 > size
      )
        return
      const ownerEnd = ownerAt + 8 + 4 * (descriptor[ownerAt + 1] ?? 0)
      const daclEnd = daclAt + descriptor.readUInt16LE(daclAt + 2)
      if (ownerEnd > size || daclEnd < daclAt + 8 || daclEnd > size) return
      return {
        descriptor,
        control,
        owner: descriptor.subarray(ownerAt, ownerEnd),
        dacl: descriptor.subarray(daclAt, daclEnd),
      }
    }
    const handleAccess = (handle: bigint) =>
      access((bytes, size, needed) =>
        security.GetKernelObjectSecurity(handle, information, bytes, size, needed),
      )
    const validHandle = (handle: bigint) => handle !== 0n && handle !== 0xffff_ffff_ffff_ffffn
    // Only NORMAL/ARCHIVE plain source files are eligible. Copying an EFS file's DACL
    // is insufficient, and offline/reparse/special sources are not safe to stage.
    const plain = (attributes: number) => (attributes & ~0xa0) === 0
    const info = (handle: bigint) => {
      const data = Buffer.alloc(52) // BY_HANDLE_FILE_INFORMATION
      if (
        kernel.GetFileInformationByHandle(handle, ptr(data)) === 0 ||
        !plain(data.readUInt32LE(0)) ||
        data.readUInt32LE(40) !== 1
      )
        return
      return Buffer.concat([data.subarray(28, 32), data.subarray(44, 52)])
    }
    // FILE_FLAG_OPEN_REPARSE_POINT; read share only, so neither writes nor deletes can race staging.
    const readonlyGuard = (filename: Buffer) =>
      kernel.CreateFileW(ptr(filename), 0x80020000, 1, null, 3, 0x00200000, null)
    if (!plain(kernel.GetFileAttributesW(ptr(originalPath)))) return false
    let sourceOpen = true
    const sourceHandle = yield* Effect.acquireRelease(
      Effect.try(() => readonlyGuard(originalPath)),
      (handle) =>
        Effect.sync(() => {
          if (sourceOpen && validHandle(handle)) kernel.CloseHandle(handle)
        }),
    )
    if (!validHandle(sourceHandle)) return false
    const originalId = yield* Effect.try(() => info(sourceHandle))
    const original = yield* Effect.try(() => handleAccess(sourceHandle))
    if (originalId === undefined || original === undefined || !(yield* stillExpected)) return false
    // Windows can clear an ACE's inherited provenance bit when protecting a copied DACL. The
    // bit is not a permission; compare all other header and ordered ACE bytes exactly.
    const normalizedAcl = (acl: Buffer) => {
      const copy = Buffer.from(acl)
      let start = 8
      const count = copy.readUInt16LE(4)
      for (let index = 0; index < count; index++) {
        if (start + 4 > copy.length) return
        const size = copy.readUInt16LE(start + 2)
        if (size < 4 || start + size > copy.length) return
        copy[start + 1] = (copy[start + 1] ?? 0) & ~0x10
        start += size
      }
      return copy
    }
    const originalAcl = normalizedAcl(original.dacl)
    if (originalAcl === undefined) return false
    const matchesOriginal = (other: ReturnType<typeof access>) =>
      other !== undefined &&
      other.owner.equals(original.owner) &&
      normalizedAcl(other.dacl)?.equals(originalAcl) === true
    const stagedId = yield* Effect.acquireUseRelease(
      Effect.try(() => {
        // Apply the original access policy at creation. No plaintext is ever staged in a file
        // with the parent directory's inherited permissions.
        original.descriptor.writeUInt16LE(original.control | 0x1000, 2)
        const attributes = Buffer.alloc(24)
        attributes.writeUInt32LE(24)
        attributes.writeBigUInt64LE(BigInt(ptr(original.descriptor)), 8)
        const handle = kernel.CreateFileW(
          ptr(stagePath),
          0x40020000,
          0,
          ptr(attributes),
          1,
          0x80,
          null,
        )
        if (!validHandle(handle)) return
        created()
        return handle
      }),
      (handle) =>
        handle === undefined
          ? Effect.succeed(undefined)
          : Effect.try(() => {
              const stage = handleAccess(handle)
              const identity = info(handle)
              if (
                stage === undefined ||
                identity === undefined ||
                (stage.control & 0x1000) === 0 ||
                !matchesOriginal(stage)
              )
                return
              const data = Buffer.from(content, "utf8")
              const bytes = new Uint32Array(1)
              if (
                kernel.WriteFile(handle, ptr(data), data.length, ptr(bytes), null) !== 0 &&
                bytes[0] === data.length &&
                kernel.FlushFileBuffers(handle) !== 0
              )
                return identity
            }),
      (handle) =>
        handle === undefined
          ? Effect.void
          : Effect.sync(() => {
              kernel.CloseHandle(handle)
            }),
    )
    if (stagedId === undefined || !(yield* stillExpected)) return false
    let stageOpen = true
    const stageGuard = yield* Effect.acquireRelease(
      Effect.try(() => readonlyGuard(stagePath)),
      (handle) =>
        Effect.sync(() => {
          if (stageOpen && validHandle(handle)) kernel.CloseHandle(handle)
        }),
    )
    if (!validHandle(stageGuard)) return false
    return yield* Effect.try(() => {
      if (
        info(sourceHandle)?.equals(originalId) !== true ||
        info(stageGuard)?.equals(stagedId) !== true ||
        !matchesOriginal(handleAccess(sourceHandle)) ||
        !matchesOriginal(handleAccess(stageGuard))
      )
        return false
      const planned = Buffer.from(content, "utf8")
      const actual = Buffer.alloc(planned.length + 1)
      const bytes = new Uint32Array(1)
      if (
        kernel.ReadFile(stageGuard, ptr(actual), actual.length, ptr(bytes), null) === 0 ||
        bytes[0] !== planned.length ||
        !actual.subarray(0, planned.length).equals(planned)
      )
        return false
      // ReplaceFileW requires DELETE access. Release our own pins only after checking both
      // identities/attributes and transition synchronously to replacement with no await.
      stageOpen = kernel.CloseHandle(stageGuard) === 0
      sourceOpen = kernel.CloseHandle(sourceHandle) === 0
      if (
        stageOpen ||
        sourceOpen ||
        !plain(kernel.GetFileAttributesW(ptr(originalPath))) ||
        !plain(kernel.GetFileAttributesW(ptr(stagePath)))
      )
        return false
      return (
        kernel.ReplaceFileW(ptr(originalPath), ptr(stagePath), ptr(backupPath), 0, null, null) !== 0
      )
    })
  }).pipe(Effect.scoped)
  return yield* guarded.pipe(Effect.orElseSucceed(() => false))
})

const lockedText = (path: string) =>
  `Could not lock this Codex profile's delegation migration; kept config.toml unchanged. If no other setup is running, one that was stopped left the lock: delete ${path} and run setup again.`

const replaceProfileText = Effect.fn("replaceExistingCodexProfileText")(function* (
  home: string,
  before: string,
  content: string,
  name: "config.toml" | "AGENTS.md" = "config.toml",
  retainedBackup?: string,
) {
  const lockPath = yield* inside(home, delegationLock)
  const path = yield* inside(home, name)
  yield* io(lockPath, () => mkdir(dirname(lockPath), { recursive: true, mode: 0o700 }))
  yield* Effect.acquireUseRelease(
    io(lockPath, () => open(lockPath, "wx", 0o600)).pipe(
      Effect.mapError(() => fail(lockedText(lockPath))),
    ),
    () =>
      Effect.gen(function* () {
        const original = yield* statOptional(path)
        const windows = process.platform === "win32"
        if (
          original === undefined ||
          !original.isFile() ||
          original.isSymbolicLink() ||
          original.nlink !== 1 ||
          (!windows &&
            (process.getuid?.() !== original.uid ||
              (name === "config.toml" && (original.mode & 0o077) !== 0)))
        )
          return yield* fail(
            "Could not verify private permissions for this Codex config; kept it unchanged.",
          )
        const next = `${path}.${randomUUID()}.tmp`
        let created = false
        const sameFile = () =>
          Effect.gen(function* () {
            if ((yield* read(home, name)) !== before) return false
            const now = yield* statOptional(yield* inside(home, name))
            return (
              now?.isFile() === true &&
              now.nlink === 1 &&
              now.dev === original.dev &&
              now.ino === original.ino &&
              now.mode === original.mode &&
              now.uid === original.uid &&
              now.gid === original.gid &&
              now.mtimeMs === original.mtimeMs
            )
          })
        if (!(yield* sameFile()))
          return yield* fail("Codex config changed; kept the newer settings.")
        yield* Effect.gen(function* () {
          if (!windows) {
            yield* Effect.acquireUseRelease(
              io(next, () => open(next, "wx", 0o600)),
              (file) =>
                Effect.gen(function* () {
                  created = true
                  yield* io(next, () => file.writeFile(content))
                }),
              (file) => io(next, () => file.close()).pipe(Effect.ignore),
            )
            const staged = yield* io(next, () => lstat(next))
            if (staged.gid !== original.gid)
              yield* io(next, () => chown(next, original.uid, original.gid))
            yield* io(next, () => chmod(next, original.mode & 0o777))
          }
          if (!(yield* sameFile()))
            return yield* fail("Codex config changed; kept the newer settings.")
          if (!windows) {
            if (retainedBackup !== undefined)
              yield* io(retainedBackup, () =>
                writeFile(retainedBackup, before, { flag: "wx", mode: 0o600 }),
              )
            if (!(yield* sameFile()))
              return yield* fail(`Codex ${name} changed; kept the newer version.`)
            yield* io(path, () => rename(next, path))
            return
          }
          // ReplaceFileW retains the original backup's access controls, including for user instructions.
          const backup = retainedBackup ?? `${path}.${randomUUID()}.holyagent-backup`
          if (
            yield* replaceWindowsConfig(path, next, backup, content, sameFile(), () => {
              created = true
            })
          ) {
            if (retainedBackup === undefined) yield* io(backup, () => rm(backup, { force: true }))
            return
          }
          const retained = yield* statOptional(backup)
          if (retained?.isFile() === true && !retained.isSymbolicLink()) {
            if (
              (yield* statOptional(path)) === undefined &&
              (yield* io(backup, () => readFile(backup, "utf8"))) === before
            )
              yield* io(path, () => linkFile(backup, path)).pipe(Effect.ignore)
            if ((yield* read(home, name)) === before)
              yield* io(backup, () => rm(backup, { force: true }))
            else
              return yield* fail(
                `Windows could not preserve config.toml automatically. The previous file is retained at ${backup}.`,
              )
          }
          return yield* fail(
            "Windows did not confirm replacement with the existing config access controls; review config.toml before retrying.",
          )
        }).pipe(
          Effect.ensuring(
            Effect.suspend(() =>
              created ? io(next, () => rm(next, { force: true })).pipe(Effect.ignore) : Effect.void,
            ),
          ),
        )
      }).pipe(Effect.uninterruptible),
    (lock) =>
      Effect.gen(function* () {
        yield* io(lockPath, () => lock.close()).pipe(Effect.ignore)
        yield* io(lockPath, () => rm(lockPath, { force: true })).pipe(Effect.ignore)
      }),
  )
})

const store = Effect.fn("writeOwnedCodexSetupFile")(function* (
  home: string,
  relativePath: string,
  expected: string | undefined,
  content: string,
  during = "during setup",
) {
  if (expected === content) return
  const path = yield* inside(home, relativePath)
  yield* io(path, () => mkdir(dirname(path), { recursive: true }))
  if ((yield* read(home, relativePath)) !== expected)
    return yield* fail(`Profile changed ${during}: ${path}`)
  if (expected === undefined) {
    yield* io(path, () => writeFile(path, content, { flag: "wx", mode: 0o600 }))
    return
  }
  const next = `${path}.${randomUUID()}.tmp`
  yield* io(path, () => writeFile(next, content, { flag: "wx", mode: 0o600 }))
  yield* Effect.gen(function* () {
    if ((yield* read(home, relativePath)) !== expected)
      return yield* fail(`Profile changed ${during}: ${path}`)
    yield* io(path, () => rename(next, path))
  }).pipe(Effect.ensuring(io(next, () => rm(next, { force: true })).pipe(Effect.ignore)))
})

const checkNativeCodex = Effect.fn("validateNativeCodexCapabilities")(function* (
  run: (args: ReadonlyArray<string>, profile?: string) => Effect.Effect<string, StartupStageError>,
  managedCloud = false,
) {
  // Even harmless CLI probes can initialize helper files. Keep probes out of the target profile.
  return yield* Effect.acquireUseRelease(
    io(tmpdir(), () => mkdtemp(join(tmpdir(), "holyagent-codex-probe-"))),
    (probe) =>
      Effect.gen(function* () {
        const release = codexVersion.exec(yield* run(["--version"], probe))?.[1]
        if (release === undefined)
          return yield* fail("`codex --version` did not identify the native CLI.")
        yield* Effect.forEach(nativeQueries, ({ path, flags }) =>
          Effect.gen(function* () {
            const help = yield* run([...path, "--help"], probe)
            const command = `codex ${path.join(" ")}`
            const usage = new RegExp(`^Usage: codex(?:\\.exe)? ${path.join(" ")}(?:\\s|$)`, "m")
            if (!usage.test(help)) return yield* fail(`${command} is not available.`)
            for (const flag of flags)
              if (!new RegExp(`(?:^|[ \\t,])--${flag}(?:[ \\t=,]|$)`, "m").test(help))
                return yield* fail(`${command} does not support --${flag}.`)
          }),
        ).pipe(Effect.mapError(({ detail }) => fail(`Detected Codex ${release}. ${detail}`)))
        return release
      }),
    (probe) => io(probe, () => rm(probe, { recursive: true, force: true })).pipe(Effect.ignore),
  ).pipe(
    Effect.mapError((error) =>
      fail(
        `Incompatible native Codex CLI. ${error.detail} ${managedCloud ? managedCodexUnavailable : updateCodex}`,
      ),
    ),
  )
})

/** Provision the selected Codex home using the native marketplace and plugin commands. */
export const setupCodex = Effect.fn("setupCodex")(function* (env: Env, options: CodexSetupOptions) {
  if (!isAbsolute(options.home)) return yield* fail("--codex-home must be an absolute path")
  const home = yield* canonicalProfile(options.home)
  if (home === dirname(home))
    return yield* fail("Choose a dedicated Codex profile, not a filesystem root")
  const freshProfile = (yield* statOptional(home)) === undefined
  const version = options.version ?? CODEX_ASSET_VERSION
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version))
    return yield* fail("Invalid HolyAgent plugin version")
  const missingNative = options.managedCloud ? managedCodexUnavailable : installCodex
  const shell = yield* Shell
  const native = yield* shell.which("codex", { includeBunBin: true })
  if (!options.dryRun && Option.isNone(native))
    return yield* fail(`Codex is not on PATH. Preview does not require it. ${missingNative}`)
  const run = (args: ReadonlyArray<string>, profile = home) =>
    shell
      .run("codex", args, {
        cwd: homeDirectory(env),
        env: { CODEX_HOME: profile, NO_COLOR: "1" },
      })
      .pipe(
        Effect.flatMap((result) =>
          result.exitCode === 0
            ? Effect.succeed(result.stdout)
            : Effect.fail(
                fail(
                  `codex ${args.join(" ")} failed (exit ${result.exitCode}): ${result.stderr.trim().slice(0, 600)}`,
                ),
              ),
        ),
      )
  const desired = yield* codexStartupFiles(home, options.catalog, version)
  const legacy = codexMarketplaceFiles().map(({ path, content }) => ({
    path: join(CODEX_STARTUP_MARKETPLACE, path),
    content,
  }))
  const config = desired.find(({ path }) => path === "config.toml")?.content
  if (config === undefined) return yield* fail("Missing bundled Codex startup configuration")
  const beforeConfig = yield* read(home, "config.toml")
  const beforeOverride = yield* read(home, "AGENTS.override.md")
  if (beforeOverride?.trim())
    return yield* fail(
      "This profile has an AGENTS.override.md that would hide HolyAgent startup guidance. Kept it unchanged. Use another --codex-home.",
    )
  const settings = beforeConfig === undefined ? {} : yield* parseToml(beforeConfig)
  if (record(settings.features).plugins === false)
    return yield* fail(
      "This profile disables Codex plugins ([features] plugins = false). No files changed.",
    )
  const rootOnlyPolicy = options.catalog === undefined ? undefined : yield* parseToml(config)
  if (beforeConfig !== undefined && rootOnlyPolicy !== undefined) {
    const policy = yield* Effect.result(checkRootOnlyPolicy(settings, rootOnlyPolicy))
    if (policy._tag === "Failure") {
      if (!options.dryRun || options.managedInstructions !== "review") return yield* policy.failure
      return {
        ok: true,
        fingerprint: digest(
          JSON.stringify([home, beforeConfig, options.catalog, "unresolved-policy"]),
        ),
        lines: [
          `~ Codex home: ${home}`,
          "~ Choose to keep this profile’s delegation instead of applying the requested root-only policy.",
        ],
        managedConflicts: [
          {
            file: join(home, "config.toml"),
            detail: `The requested root-only policy differs at: ${rootOnlyDifferences(settings, rootOnlyPolicy).join(", ")}. No settings can be replaced here.`,
            delegation: "preserve-required" as const,
          },
        ],
      }
    }
  }
  const market = join(home, CODEX_STARTUP_MARKETPLACE)
  const registration = record(settings.marketplaces)[CODEX_MARKETPLACE]
  const registered = record(registration)
  if (registration !== undefined && Object.keys(registered).length === 0)
    return yield* marketplaceConflict(undefined)
  const link = yield* marketplaceLink(registered, market)
  const relinkedConfig =
    link.kind === "relink" && beforeConfig !== undefined
      ? yield* relinkMarketplaceConfig(beforeConfig, settings, market)
      : undefined
  const plugin = record(record(settings.plugins)[CODEX_PLUGIN])
  if (plugin.enabled === false)
    return yield* fail(
      "The HolyAgent Codex plugin is disabled in this profile; left that choice unchanged",
    )
  const beforeReceipt = yield* read(home, receiptFile)
  const receipt =
    beforeReceipt === undefined
      ? { files: {} as Readonly<Record<string, string>> }
      : yield* settledReceipt(home, yield* receiptFor(beforeReceipt))
  const legacyEdit =
    beforeConfig === undefined || rootOnlyPolicy !== undefined
      ? undefined
      : yield* managedDelegationEdit(beforeConfig, settings)
  let repairable: { readonly before: string; readonly after: string } | undefined
  if (
    beforeConfig !== undefined &&
    legacyEdit !== undefined &&
    beforeReceipt !== undefined &&
    !("preserveDelegation" in receipt) &&
    link.kind === "keep" &&
    plugin.enabled === true
  ) {
    const existingGuidance = yield* read(home, "AGENTS.md")
    if (
      existingGuidance !== undefined &&
      Object.hasOwn(receipt.files, "AGENTS.md") &&
      digest(existingGuidance) === receipt.files["AGENTS.md"] &&
      (yield* priorMarketplaceProof(market)) === digest(beforeReceipt)
    )
      repairable = { before: beforeConfig, after: legacyEdit }
  }
  if (
    options.repairDelegation === true &&
    (repairable === undefined ||
      (!options.dryRun && options.expectedPlan === undefined && options.force !== true))
  )
    return yield* fail("Review the current receipt-backed Codex delegation repair before applying.")
  const migration =
    options.repairDelegation === true || options.force === true ? repairable : undefined
  const features = record(settings.features)
  const restrictions = [
    ...(record(settings.agents).enabled === false ? ["agents.enabled = false"] : []),
    ...(features.multi_agent === false ? ["features.multi_agent = false"] : []),
    ...(features.collab === false ? ["features.collab = false"] : []),
    ...(features.multi_agent_v2 === false ? ["features.multi_agent_v2 = false"] : []),
    ...(record(features.multi_agent_v2).disable_native_tools === true
      ? ["features.multi_agent_v2.disable_native_tools = true"]
      : []),
  ]
  const assets = yield* Effect.forEach(
    desired.filter(({ path }) => path !== "config.toml"),
    (asset) =>
      Effect.gen(function* () {
        const before = yield* read(home, asset.path)
        const previousDigest = receipt.files[asset.path]
        const beforeDigest = before === undefined ? undefined : digest(before)
        if (asset.path === "AGENTS.md" && before !== undefined && before.includes(rootBlockStart)) {
          const kept = keepRootInstructions(before, asset.content, receipt.files[rootBlockReceipt])
          if (kept.blockDigest !== undefined)
            return {
              ...asset,
              content: kept.text,
              before,
              conflict: false,
              rootConflict: false,
              rootBlockDigest: kept.blockDigest,
              rootAction: "append" as const,
            }
        }
        const edited =
          before !== undefined &&
          before !== asset.content &&
          beforeDigest !== previousDigest &&
          beforeDigest !== legacySkillDigests.get(asset.path) &&
          before !== legacy.find(({ path }) => path === asset.path)?.content
        if (asset.path === "AGENTS.md" && before !== undefined && edited) {
          if (options.managedInstructions === undefined && options.force !== true)
            return yield* fail(
              "Existing Codex AGENTS.md needs review. Kept it unchanged. Open interactive setup or explicitly use --force.",
            )
          if (!options.dryRun && options.expectedPlan === undefined && options.force !== true)
            return yield* fail("Review the existing Codex AGENTS.md before applying.")
          const replace = options.force === true || options.replaceRootInstructions === true
          const kept = replace
            ? undefined
            : keepRootInstructions(before, asset.content, receipt.files[rootBlockReceipt])
          return {
            ...asset,
            content: kept?.text ?? asset.content,
            before,
            conflict: replace,
            rootConflict: true,
            rootBlockDigest: kept?.blockDigest,
            rootAction: replace ? "replace" : kept?.blockDigest === undefined ? "leave" : "append",
          }
        }
        const conflict =
          edited &&
          previousDigest !== undefined &&
          /^[a-f0-9]{64}$/.test(previousDigest) &&
          ownedInstruction(asset, before)
        if (
          edited &&
          !(
            conflict &&
            (options.dryRun
              ? options.managedInstructions === "review"
              : options.managedInstructions === "replace" && options.expectedPlan !== undefined)
          )
        )
          return yield* fail(`Kept modified or unowned Codex setup file: ${join(home, asset.path)}`)
        return {
          ...asset,
          before,
          conflict,
          rootConflict: false,
          rootBlockDigest: undefined,
          rootAction: undefined,
        }
      }),
  )
  const sourceRoot = join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent")
  const pluginAssets = assets.filter(({ path }) => path.startsWith(sourceRoot))
  const retired: CodexAsset[] = []
  for (const [name, shippedDigests] of Object.entries(retiredSkillDigests)) {
    const path = join(sourceRoot, "skills", name, "SKILL.md")
    const content = yield* read(home, path)
    if (content === undefined) continue
    const shipped: ReadonlyArray<string> = shippedDigests
    if (!shipped.includes(digest(content)) || receipt.files[path] !== digest(content))
      return yield* fail(`Kept edited or unowned legacy skill ${name}. Review it before migrating.`)
    retired.push({ path, content })
  }
  // A skill file that setup wrote for an earlier version and this one no longer ships. Left there, it
  // would stand beside the skill that replaced it, so it goes while it is as the receipt records it.
  for (const [path, recorded] of Object.entries(receipt.files)) {
    if (!path.startsWith(`${pluginsRoot}${sep}`) || retired.some((old) => old.path === path))
      continue
    if (assets.some((asset) => asset.path === path)) continue
    const content = yield* read(home, path)
    if (content === undefined) continue
    if (digest(content) !== recorded)
      return yield* fail(
        `Kept edited legacy skill file: ${join(home, path)}. Review it before migrating.`,
      )
    retired.push({ path, content })
  }
  // The profile an earlier version wrote for each role. One that is as setup wrote it goes, and one
  // that is not stays as the user's own file, since HolyAgent no longer launches it.
  const replaced: Array<CodexAsset & { readonly by: string; readonly owned: boolean }> = []
  for (const [path, by] of Object.entries(CODEX_REPLACED_PROFILES)) {
    const content = yield* read(home, path)
    if (content !== undefined)
      replaced.push({ path, content, by, owned: digest(content) === receipt.files[path] })
  }
  const beforePlugin = [
    ...pluginAssets,
    // The check walks up to the main plugin's folder, which a file of another plugin is not under.
    ...retired.filter(({ path }) => path.startsWith(`${sourceRoot}${sep}`)),
  ]
  yield* checkPluginTree(home, sourceRoot, beforePlugin, false)
  // An AGENTS.md that setup left as the user wrote it is not setup's to take back, so the receipt
  // does not claim it: turning Codex off would otherwise delete the user's file.
  const claimed = assets.filter(({ rootAction }) => rootAction !== "leave")
  const digests = ({ path, content, rootBlockDigest }: (typeof assets)[number]) => [
    [path, digest(content)] as const,
    ...(rootBlockDigest === undefined ? [] : [[rootBlockReceipt, rootBlockDigest] as const]),
  ]
  // A new receipt must not make an originally unowned config eligible on the next run.
  let preserveDelegation = repairable === undefined
  const receiptText = (files: Readonly<Record<string, string>>) =>
    `${JSON.stringify(
      {
        version: 1,
        files,
        ...(preserveDelegation ? { preserveDelegation: true } : {}),
      },
      null,
      2,
    )}\n`
  const nextFiles = Object.fromEntries(claimed.flatMap(digests))
  // What the receipt says from the first write until every step has passed. The profiles that are
  // replaced keep their entries, since they are removed last. A file that is new has no earlier digest
  // to keep, so it goes under its own name, which an earlier version of setup can also read.
  const pendingFiles: Readonly<Record<string, string>> = Object.fromEntries([
    ...Object.entries(receipt.files).filter(([path]) => !retired.some((old) => old.path === path)),
    ...claimed.flatMap((asset) =>
      digests(asset).map(([key, next]) => [
        asset.before === asset.content ||
        (asset.path !== "AGENTS.md" && receipt.files[key] === undefined)
          ? key
          : key + pendingWrite,
        next,
      ]),
    ),
  ])
  const cache = join("plugins", "cache", CODEX_MARKETPLACE, "holyagent", version)
  const expectedCache = pluginAssets.map(({ path, content }) => ({
    path: join(cache, path.slice(sourceRoot.length + 1)),
    content,
  }))
  const cached = yield* statOptional(yield* inside(home, cache))
  if (cached !== undefined) yield* checkPluginTree(home, cache, expectedCache, true)
  const install = plugin.enabled !== true || cached === undefined
  const fingerprint = digest(
    JSON.stringify([
      home,
      freshProfile,
      version,
      beforeConfig,
      beforeOverride,
      beforeReceipt,
      link,
      install,
      options.catalog,
      options.repairDelegation,
      options.force,
      options.replaceRootInstructions,
      migration?.after,
      retired,
      assets.map(({ path, before, content }) => [path, before, content]),
      replaced,
    ]),
  )
  if (options.expectedPlan !== undefined && options.expectedPlan !== fingerprint)
    return yield* fail("The Codex profile changed after review. Open setup and review it again.")
  // A pure function of `beforeConfig`, which the fingerprint holds, so the plan needs no entry of
  // its own; a new profile gets the table like any other.
  const hostPlan = yield* planCodexHost(beforeConfig ?? "")
  const lines = [
    `~ Codex home: ${home}`,
    ...(options.dryRun && retired.length > 0
      ? ["+ Codex skills: would move unchanged, receipt-backed legacy skills to recovery backups"]
      : []),
    `~ Startup: ${rootOnlyPolicy === undefined ? "native Codex delegation settings preserved (availability not verified)" : "configured for native V1 root-only (depth one); no live session checked"}`,
    ...(options.dryRun && Option.isNone(native)
      ? [`~ Codex CLI: not on PATH. ${missingNative}`]
      : []),
    ...(beforeConfig === undefined
      ? [
          "+ Codex config: initialize the selected profile",
          ...(options.dryRun && freshProfile && rootOnlyPolicy === undefined
            ? [
                "~ Codex config: the optional question input is enabled only for a fresh config on stable Codex 0.172.0 or newer.",
              ]
            : []),
        ]
      : ["= Codex config: keeping existing settings"]),
    hostPlan.kind === "append"
      ? `+ Codex host: set ${hostVariable}=codex for the commands Codex runs (shell_environment_policy.set)`
      : hostPlan.kind === "present"
        ? `= Codex host: ${hostVariable}=codex is already set for the commands Codex runs`
        : `~ Codex host: left config.toml unchanged (${hostPlan.reason}). Set ${hostVariable} = "codex" under [shell_environment_policy.set] so HolyAgent's commands see the Codex host`,
    ...(migration !== undefined && options.dryRun
      ? [
          "+ Codex delegation: would remove only legacy agents.enabled and features.multi_agent_v2 after verifying Codex 0.172.0 or newer",
        ]
      : rootOnlyPolicy === undefined &&
          migration === undefined &&
          explicitDelegationRestriction(settings)
        ? [
            "~ Codex delegation: kept existing restrictions in this profile. The plugin does not enable native delegation. Review the profile's settings if this is unexpected.",
          ]
        : rootOnlyPolicy === undefined &&
            migration === undefined &&
            record(settings.features).multi_agent_v2 === false
          ? [
              "~ Codex delegation: kept this profile's multi_agent_v2 setting. In Codex 0.172.0, that flag alone does not disable all native delegation.",
            ]
          : []),
    ...assets
      .filter(({ before, content }) => before !== content)
      .map(({ path, rootAction }) =>
        rootAction === "replace"
          ? "+ Codex AGENTS.md: replace the existing file and save a recovery backup"
          : rootAction === "append"
            ? "+ Codex AGENTS.md: keep user instructions and write one managed block"
            : `+ Codex asset: ${path}`,
      ),
    ...replaced.map(({ path, by, owned }) =>
      owned
        ? `- Codex ${path}: replaced by ${by}, since agents are now named by tier and kind and the brief names the role`
        : `~ Codex ${path}: kept (not as setup wrote it), but HolyAgent now launches ${by}; carry over what you need and delete this file`,
    ),
    ...(assets.some(({ rootAction }) => rootAction === "leave")
      ? [
          "~ Codex AGENTS.md: kept existing instructions unchanged; the old managed block could not be updated safely.",
        ]
      : []),
    ...(link.kind === "add" ? ["+ Codex plugin: register the local marketplace"] : []),
    ...(link.kind === "relink"
      ? ["+ Codex plugin: relink the verified HolyAgent marketplace"]
      : []),
    ...(install
      ? [`+ Codex plugin: install ${CODEX_PLUGIN} ${version}`]
      : options.dryRun
        ? [`= Codex plugin: ${version} already present in the local cache`]
        : []),
    ...(record(settings.skills).include_instructions === false
      ? [
          "~ Codex skills: this profile disables automatic skill listings. HolyAgent skills will not be listed in the prompt under this setting.",
        ]
      : []),
    options.managedCloud
      ? "~ Profile setup does not change a running managed session. Verify the configured profile and skills in a fresh managed task."
      : `~ ${startCodex(home, options.alternateProfile ?? home !== defaultCodexHome(env, homeDirectory(env)))}`,
  ]
  const managedConflicts: ReadonlyArray<ManagedSetupConflict> = [
    ...assets
      .filter(({ conflict, rootConflict }) => conflict && rootConflict !== true)
      .map(({ path }) => ({
        file: join(home, path),
        detail:
          "Edited since setup. Replace with the bundled instructions and save a copy of the current file.",
      })),
    ...(options.managedInstructions === "review" &&
    options.force !== true &&
    assets.some(({ rootConflict }) => rootConflict === true)
      ? [
          {
            file: join(home, "AGENTS.md"),
            detail:
              "Existing root instructions. Keep the user text by default, or review an explicit replacement with a recovery backup.",
            rootInstructions: true as const,
          },
        ]
      : []),
    ...(options.managedInstructions === "review" &&
    options.force !== true &&
    rootOnlyPolicy === undefined &&
    restrictions.length > 0
      ? [
          {
            file: join(home, "config.toml"),
            detail:
              repairable === undefined
                ? `Current policy: ${restrictions.join(", ")}. Setup keeps these settings. No verified managed repair is available.`
                : `Legacy HolyAgent policy: ${restrictions.join(", ")}. Keep it or explicitly review removing only the two managed keys.`,
            delegation: repairable === undefined ? ("preserved" as const) : ("repairable" as const),
          },
        ]
      : []),
  ]
  if (options.dryRun)
    return {
      ok: true,
      lines,
      fingerprint,
      ...(managedConflicts.length > 0 ? { managedConflicts } : {}),
    }
  const lockPath = yield* inside(home, delegationLock)
  if (migration !== undefined && (yield* statOptional(lockPath)) !== undefined)
    return yield* fail(lockedText(lockPath))
  const backups: string[] = []
  let rootWrite: { before: string; after: string } | undefined
  let relinked = false
  let nativeRelease: string | undefined
  let currentReceipt = beforeReceipt
  const writeReceipt = (text: string) =>
    store(home, receiptFile, currentReceipt, text).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          currentReceipt = text
        }),
      ),
      Effect.uninterruptible,
    )
  const backupRoot = join("holyagent", "setup-backups", randomUUID())
  const verifyActiveMarketplace = Effect.fn("verifyActiveCodexMarketplace")(function* () {
    const liveConfig = yield* read(home, "config.toml")
    if (liveConfig === undefined) return yield* fail("Codex config.toml disappeared during setup.")
    const liveSettings = yield* parseToml(liveConfig)
    const active = record(record(liveSettings.marketplaces)[CODEX_MARKETPLACE])
    if ((yield* marketplaceLink(active, market)).kind !== "keep")
      return yield* fail(
        "The active Codex marketplace source changed during setup. Review it again.",
      )
    if (
      record(liveSettings.features).plugins === false ||
      record(record(liveSettings.plugins)[CODEX_PLUGIN]).enabled === false
    )
      return yield* fail("The HolyAgent plugin is now disabled. Setup kept that choice unchanged.")
    if (rootOnlyPolicy !== undefined) yield* checkRootOnlyPolicy(liveSettings, rootOnlyPolicy)
    yield* checkPluginTree(home, sourceRoot, pluginAssets, true)
  })
  const steps = [
    {
      label: "Codex runtime",
      run: Effect.gen(function* () {
        nativeRelease = yield* checkNativeCodex(run, options.managedCloud)
        if (migration !== undefined && !verifiedRootOnly(nativeRelease))
          return yield* fail(
            `Config repair needs stable Codex ${verifiedRootOnlyRelease} or newer; no profile files were changed.`,
          )
        if (rootOnlyPolicy !== undefined && !verifiedRootOnly(nativeRelease))
          return yield* fail(
            `Codex ${nativeRelease} supports plugin setup, but native root-only delegation needs stable Codex ${verifiedRootOnlyRelease} or newer. Remove --root-only-catalog to keep this profile's native delegation settings. No profile files were changed.`,
          )
        lines.push(`= Codex CLI ${nativeRelease}: marketplace and plugin commands verified`)
      }),
    },
    {
      label: "Codex profile files",
      run: Effect.gen(function* () {
        if (
          (yield* canonicalProfile(options.home)) !== home ||
          (freshProfile && (yield* statOptional(home)) !== undefined) ||
          (yield* read(home, "config.toml")) !== beforeConfig ||
          (yield* read(home, "AGENTS.override.md")) !== beforeOverride ||
          (yield* read(home, receiptFile)) !== beforeReceipt ||
          !same(yield* marketplaceLink(registered, market), link)
        )
          return yield* fail(`Profile changed during setup: ${join(home, "config.toml")}`)
        if (options.expectedPlan !== undefined)
          for (const { path, before } of [
            ...assets,
            ...replaced.map(({ path, content }) => ({ path, before: content })),
          ])
            if ((yield* read(home, path)) !== before)
              return yield* fail(
                `Profile changed during setup: ${join(home, path)}. Review it again.`,
              )
        if (retired.length > 0) yield* checkPluginTree(home, sourceRoot, beforePlugin, false)
        for (const [index, asset] of retired.entries()) {
          const legacyPath = yield* inside(home, asset.path)
          const backupRelative = join(backupRoot, asset.path)
          const backup = yield* inside(home, backupRelative)
          yield* io(backup, () => mkdir(dirname(backup), { recursive: true, mode: 0o700 }))
          if ((yield* read(home, asset.path)) !== asset.content)
            return yield* fail("The legacy skill changed. Review it before migrating.")
          yield* Effect.gen(function* () {
            yield* io(legacyPath, () => rename(legacyPath, backup))
            const removed = yield* Effect.gen(function* () {
              if ((yield* read(home, backupRelative)) !== asset.content)
                return yield* fail("The legacy skill was edited during migration.")
              // The folders it leaves empty go too, up to the marketplace's `plugins/`; one that
              // holds a file this version ships, or one still to retire, stays.
              const holds = (folder: string) =>
                [...assets, ...retired.slice(index + 1)].some(({ path }) =>
                  path.startsWith(`${folder}${sep}`),
                )
              for (
                let folder = dirname(asset.path);
                folder !== pluginsRoot && !holds(folder);
                folder = dirname(folder)
              ) {
                const emptied = yield* inside(home, folder)
                yield* io(emptied, () => rmdir(emptied))
              }
            }).pipe(Effect.result)
            if (removed._tag === "Failure") {
              // Never replace a newly created file or remove anything added to the directory.
              const restored = yield* io(legacyPath, () => linkFile(backup, legacyPath)).pipe(
                Effect.result,
              )
              if (restored._tag === "Success")
                yield* io(backup, () => rm(backup)).pipe(Effect.ignore)
              return yield* fail(
                `The legacy skill directory changed. Review it and recovery backup ${backup}.`,
              )
            }
          }).pipe(Effect.uninterruptible)
          backups.push(backup)
          lines.push(`+ Codex legacy skill: backup saved in ${backup}`)
        }
        yield* io(home, () => mkdir(home, { recursive: true, mode: 0o700 }))
        yield* writeReceipt(receiptText(pendingFiles))
        if (beforeConfig === undefined) {
          const questions =
            freshProfile && rootOnlyPolicy === undefined && verifiedRootOnly(nativeRelease)
          yield* store(
            home,
            "config.toml",
            undefined,
            questions ? auditableCodexQuestionConfig : config,
          )
          if (questions)
            lines.push(
              `+ Codex config: enabled question input for this new Codex ${nativeRelease} profile`,
            )
        }
        for (const asset of assets) {
          if (
            asset.path === "AGENTS.md" &&
            asset.before !== undefined &&
            asset.before !== asset.content
          ) {
            const backup = asset.conflict
              ? yield* inside(home, join(backupRoot, asset.path))
              : undefined
            if (backup !== undefined)
              yield* io(backup, () => mkdir(dirname(backup), { recursive: true, mode: 0o700 }))
            yield* replaceProfileText(home, asset.before, asset.content, "AGENTS.md", backup)
            rootWrite = { before: asset.before, after: asset.content }
            if (backup !== undefined) {
              backups.push(backup)
              lines.push(`+ Codex instructions: backup saved in ${backup}`)
            }
            continue
          }
          const replace = store(home, asset.path, asset.before, asset.content)
          if (!asset.conflict || asset.before === undefined) {
            yield* replace
            continue
          }
          const backup = join(backupRoot, asset.path)
          yield* store(home, backup, undefined, asset.before)
          const backupFile = join(home, backup)
          backups.push(backupFile)
          yield* replace.pipe(
            Effect.uninterruptible,
            Effect.onError(() =>
              Effect.gen(function* () {
                if ((yield* read(home, asset.path)) !== asset.before) return
                yield* io(backupFile, () => rm(backupFile, { force: true }))
                backups.pop()
              }).pipe(Effect.ignore),
            ),
          )
          lines.push(`+ Codex instructions: backup saved in ${backupFile}`)
        }
        yield* checkPluginTree(home, sourceRoot, pluginAssets, true)
      }),
    },
    ...(link.kind === "add" || relinkedConfig !== undefined
      ? [
          {
            label: "Codex marketplace",
            run: Effect.gen(function* () {
              if (relinkedConfig !== undefined) {
                if (!same(yield* marketplaceLink(registered, market), link))
                  return yield* fail(
                    "The previous HolyAgent marketplace changed. Review setup again.",
                  )
                yield* Effect.gen(function* () {
                  yield* store(home, "config.toml", beforeConfig, relinkedConfig)
                  relinked = true
                }).pipe(Effect.uninterruptible)
                return
              }
              yield* Schema.decodeUnknownEffect(Schema.fromJsonString(MarketplaceResult))(
                yield* run(["plugin", "marketplace", "add", market, "--json"]),
              ).pipe(Effect.mapError(() => fail("Codex did not confirm the expected marketplace")))
            }),
          },
        ]
      : []),
    {
      label: "Codex plugin",
      run: Effect.gen(function* () {
        if (install) {
          yield* reportSetupActivity(`Installing ${CODEX_PLUGIN} ${version}`)
          yield* verifyActiveMarketplace()
          const result = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(PluginResult))(
            yield* run(["plugin", "add", CODEX_PLUGIN, "--json"]),
          ).pipe(Effect.mapError(() => fail("Codex did not confirm the expected plugin")))
          if (result.version !== version)
            return yield* fail(`Codex installed version ${result.version}, expected ${version}`)
          yield* checkPluginTree(home, cache, expectedCache, true)
        }
        yield* reportSetupActivity(`Checking enabled version ${version}`)
        yield* verifyActiveMarketplace()
        const list = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(PluginList))(
          yield* run(["plugin", "list", "--marketplace", CODEX_MARKETPLACE, "--json"]),
        ).pipe(Effect.mapError(() => fail("Codex did not report enabled plugins for this profile")))
        if (
          !list.installed.some(
            (item) => item.pluginId === CODEX_PLUGIN && item.enabled && item.version === version,
          )
        )
          return yield* fail(`Codex did not report ${CODEX_PLUGIN} enabled at ${version}`)
        lines.push(`= Codex plugin: enabled at ${version} in this local profile (verified)`)
      }),
    },
    ...(migration === undefined
      ? []
      : [
          {
            label: "Codex delegation",
            run: Effect.gen(function* () {
              const changed = yield* Effect.result(
                Effect.gen(function* () {
                  preserveDelegation = true
                  yield* writeReceipt(receiptText(pendingFiles))
                  yield* replaceProfileText(home, migration.before, migration.after).pipe(
                    Effect.onError(() => {
                      preserveDelegation = false
                      return writeReceipt(receiptText(pendingFiles)).pipe(Effect.ignore)
                    }),
                  )
                }).pipe(Effect.uninterruptible),
              )
              if (changed._tag === "Failure") return yield* changed.failure
              lines.push(
                "+ Codex delegation: removed the two legacy HolyAgent disable settings in this profile. Restart Codex to use native settings. Live delegation was not verified.",
              )
            }),
          },
        ]),
    // After those, so the steps above that match the config byte for byte still do. It plans again
    // from the live file, which a relink or a delegation repair may have changed.
    ...(hostPlan.kind === "append"
      ? [
          {
            label: "Codex host",
            run: Effect.gen(function* () {
              const live = yield* read(home, "config.toml")
              if (live === undefined)
                return yield* fail("Codex config.toml disappeared during setup.")
              const applied = yield* planCodexHost(live)
              if (applied.kind === "append") yield* store(home, "config.toml", live, applied.next)
              else if (applied.kind === "kept")
                lines.push(
                  `~ Codex host: left config.toml unchanged (${applied.reason}); set ${hostVariable} = "codex" under [shell_environment_policy.set]`,
                )
            }),
          },
        ]
      : []),
    // Last, so a run that fails or stops before it keeps the profiles an earlier version launches
    // and a receipt that names every file.
    {
      label: "Codex setup record",
      run: Effect.gen(function* () {
        for (const { path, content, owned } of replaced)
          if (owned) yield* dropOwnedFile(home, path, content, "during setup")
        yield* writeReceipt(receiptText(nextFiles))
      }),
    },
  ]
  yield* Effect.forEach(steps, ({ label, run }, index) =>
    withSetupPhase({ index: index + 1, total: steps.length, label }, run),
  ).pipe(
    Effect.catchTag("StartupStageError", (error) =>
      Effect.gen(function* () {
        const detail = [error.detail]
        if (relinked && beforeConfig !== undefined && relinkedConfig !== undefined) {
          const rollback = yield* Effect.result(
            store(home, "config.toml", relinkedConfig, beforeConfig),
          )
          detail.push(
            rollback._tag === "Success"
              ? "Restored the previous marketplace source."
              : "The profile changed after relinking. Kept those changes and the original marketplace files. Review config.toml before retrying.",
          )
        }
        if (rootWrite !== undefined) {
          const restored = yield* Effect.result(
            replaceProfileText(home, rootWrite.after, rootWrite.before, "AGENTS.md"),
          )
          if (restored._tag === "Success") {
            // The file is the earlier one again, so the write that is undone is no longer claimed.
            const kept = Object.entries(pendingFiles).filter(
              ([key]) =>
                key !== `AGENTS.md${pendingWrite}` && key !== rootBlockReceipt + pendingWrite,
            )
            yield* writeReceipt(receiptText(Object.fromEntries(kept))).pipe(Effect.ignore)
            detail.push("Restored the previous AGENTS.md.")
          } else detail.push("AGENTS.md changed during setup; kept the newer file.")
        }
        if (backups.length > 0) detail.push(`Backups: ${backups.join(", ")}`)
        return yield* fail(detail.join("\n"))
      }),
    ),
  )
  return { ok: true, lines, fingerprint }
})

/** What turning the Codex integration off was asked to do. */
export interface CodexUndoOptions {
  /** The absolute Codex profile setup wrote into. */
  readonly home: string
  /** Say what would be taken back and write nothing. */
  readonly dryRun: boolean
}

// The files setup writes and receipts, by their path relative to the profile. A receipt that names
// anything else is not trusted to delete it.
const ownedBySetup = (path: string): boolean => {
  const pieces = path.split(/[\\/]/)
  return (
    path === "AGENTS.md" ||
    path === "root-only-models.json" ||
    (pieces.length === 2 && pieces[0] === "agents" && (pieces[1] ?? "").startsWith("holyagent-")) ||
    (pieces[0] === "holyagent" && pieces[1] === "marketplace")
  )
}

// The text without the managed root block (and the blank line setup put before it), or undefined
// when the block is not there exactly once.
const withoutRootBlock = (before: string): { text: string; block: string } | undefined => {
  const start = before.indexOf(rootBlockStart)
  const end = before.indexOf(rootBlockEnd)
  if (
    start < 0 ||
    end <= start ||
    before.lastIndexOf(rootBlockStart) !== start ||
    before.lastIndexOf(rootBlockEnd) !== end
  )
    return undefined
  const stop = end + rootBlockEnd.length
  const newline = before.includes("\r\n") ? "\r\n" : "\n"
  const head = before.slice(0, start)
  const tail = before.slice(stop).startsWith(newline)
    ? before.slice(stop + newline.length)
    : before.slice(stop)
  return {
    text:
      (tail === "" && head.endsWith(newline + newline) ? head.slice(0, -newline.length) : head) +
      tail,
    block: before.slice(start, stop),
  }
}

// What the off switch says when a file changes under it, in place of setup's wording.
const WHILE_OFF = "while turning Codex off"

// Whether `path` is `folder` or inside it, both absolute.
const withinFolder = (folder: string, path: string): boolean => {
  const from = relative(folder, path)
  return from === "" || (from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from))
}

const dropOwnedFile = Effect.fn("dropOwnedCodexSetupFile")(function* (
  home: string,
  relativePath: string,
  expected: string,
  during: string = WHILE_OFF,
) {
  const path = yield* inside(home, relativePath)
  if ((yield* read(home, relativePath)) !== expected)
    return yield* fail(`Profile changed ${during}: ${path}`)
  yield* io(path, () => rm(path))
  // Take the folders setup made too while they are empty, but only in HolyAgent's own `holyagent`
  // folder: `agents/` is Codex's, and an empty one may be the user's.
  const own = join(home, "holyagent")
  for (let parent = dirname(path); withinFolder(own, parent); parent = dirname(parent)) {
    const emptied = yield* Effect.tryPromise(() => rmdir(parent)).pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false),
    )
    if (!emptied) break
  }
})

/**
 * Turning the Codex integration off: takes back what `holyagent setup codex` wrote and recorded in
 * the profile's receipt (`holyagent/setup-v1.json`), each file only while it still has the digest
 * setup recorded. A changed file stays with a `~` line and is the user's from then on. Setup's
 * `AGENTS.md` goes whole when it wrote the file, and only its marked block when it appended to the
 * user's own instructions, whose text stays. The marketplace folder and the root-only catalog stay
 * while `config.toml` still points at them, so Codex never loses a file it was told to read; the
 * receipt keeps their entries, and turning off again after the registration is gone finishes the
 * job. `config.toml` is never recorded (the Codex CLI and setup's host announcement write it), so
 * the `HOLYAGENT_HOST` entry, the marketplace and plugin registrations and Codex's plugin cache
 * stay, named in a `~` line for the user to remove. An `AGENTS.md` that setup kept as the user
 * wrote it is not in the receipt, so it stays whole; so does one that an older build's receipt
 * claims while it holds the managed markers and the receipt has no block key. The folders it
 * empties are taken only inside `holyagent/`: `agents/` is Codex's, so it stays. Honors `dryRun` by
 * writing nothing. Fails with StartupStageError when the profile or the receipt cannot be read,
 * when the receipt names an unsafe path (checked before anything is removed), or when a file
 * changes while it runs.
 */
export const undoCodex = Effect.fn("undoCodex")(function* (options: CodexUndoOptions) {
  if (!isAbsolute(options.home)) return yield* fail("--codex-home must be an absolute path")
  const home = yield* canonicalProfile(options.home)
  const lines: Array<string> = []
  const label = (path: string) => `Codex ${path}`
  const outcome = (done: string, would: string) => (options.dryRun ? would : done)
  const config = (yield* read(home, "config.toml")) ?? ""
  const leftInConfig = [
    ...(config.includes(hostVariable) ? ["the HOLYAGENT_HOST entry"] : []),
    ...(config.includes(CODEX_MARKETPLACE) ? ["the holyagent-local marketplace and plugin"] : []),
  ]
  const notes = () => {
    if (leftInConfig.length === 0) return
    lines.push(
      `~ Codex config.toml: setup does not record what it writes there, so these stay: ${leftInConfig.join(", ")}; remove them by hand (the Codex CLI's plugin commands list and remove the plugin and marketplace), then turn Codex off again to take the marketplace files`,
    )
  }
  const text = yield* read(home, receiptFile)
  if (text === undefined) {
    lines.push(
      `~ Codex: no setup receipt in ${join(home, receiptFile)}, so nothing is recorded as written by setup and nothing was removed`,
    )
    notes()
    return { ok: true, lines }
  }
  const recordedReceipt = yield* receiptFor(text)
  // Every path the receipt names that setup writes is checked before the first removal: an unsafe
  // entry (a `..` piece, a symlinked folder) stops the run with the profile untouched, not halfway.
  yield* Effect.forEach(
    Object.keys(recordedReceipt.files)
      .map((key) => (key.endsWith(pendingWrite) ? key.slice(0, -pendingWrite.length) : key))
      .filter((path) => path !== rootBlockReceipt && ownedBySetup(path)),
    (path) => inside(home, path),
    { discard: true },
  ).pipe(
    Effect.mapError(({ detail }) =>
      fail(`The Codex setup receipt names an unsafe path, so nothing was removed: ${detail}`),
    ),
  )
  const receipt = yield* settledReceipt(home, recordedReceipt)
  const heldBack = (path: string) =>
    path.split(/[\\/]/).join("/").startsWith(`${CODEX_STARTUP_MARKETPLACE}/`)
      ? config.includes(CODEX_MARKETPLACE)
      : path === "root-only-models.json" && config.includes(path)
  const remaining: Record<string, string> = {}
  const blockDigest = receipt.files[rootBlockReceipt]
  for (const [path, recorded] of Object.entries(receipt.files)) {
    if (path === rootBlockReceipt) continue
    if (!ownedBySetup(path)) {
      lines.push(`~ ${label(path)}: kept (not a path setup writes; remove it by hand)`)
      continue
    }
    const current = yield* read(home, path)
    if (current === undefined) {
      lines.push(`= ${label(path)}: already gone`)
      continue
    }
    if (heldBack(path)) {
      remaining[path] = recorded
      lines.push(`~ ${label(path)}: kept while config.toml still registers it`)
      continue
    }
    if (path === "AGENTS.md" && blockDigest !== undefined) {
      const split = withoutRootBlock(current)
      if (split === undefined || digest(split.block) !== blockDigest) {
        lines.push(
          `~ ${label(path)}: kept (the managed block changed since setup wrote it; remove it by hand)`,
        )
        continue
      }
      if (!options.dryRun) {
        if (split.text.trim() === "") yield* dropOwnedFile(home, path, current)
        else yield* store(home, path, current, split.text, WHILE_OFF)
      }
      lines.push(
        `- ${label(path)}: ${outcome("removed the managed block, kept your instructions", "would remove the managed block and keep your instructions (dry run, nothing written)")}`,
      )
      continue
    }
    if (
      path === "AGENTS.md" &&
      (current.includes(rootBlockStart) || current.includes(rootBlockEnd))
    ) {
      // Setup writes the file whole only without the markers. A receipt that claims a file holding
      // them and has no block key is an older build's "left as the user wrote it" case, so the
      // file is the user's.
      lines.push(
        `~ ${label(path)}: kept (it holds a managed block that setup has no record of writing, so it is your own file; remove the block by hand)`,
      )
      continue
    }
    if (digest(current) !== recorded) {
      lines.push(`~ ${label(path)}: kept (changed since setup wrote it; remove it by hand)`)
      continue
    }
    if (!options.dryRun) yield* dropOwnedFile(home, path, current)
    lines.push(`- ${label(path)}: ${outcome("removed", "would remove (dry run, nothing written)")}`)
  }
  if (!options.dryRun) {
    const next = `${JSON.stringify(
      {
        version: 1,
        files: remaining,
        ...(receipt.preserveDelegation === true ? { preserveDelegation: true } : {}),
      },
      null,
      2,
    )}\n`
    if (Object.keys(remaining).length === 0) yield* dropOwnedFile(home, receiptFile, text)
    else yield* store(home, receiptFile, text, next, WHILE_OFF)
  }
  lines.push(
    `- ${label(receiptFile)}: ${
      Object.keys(remaining).length === 0
        ? outcome("removed", "would remove (dry run, nothing written)")
        : outcome("kept the entries still needed", "would keep the entries still needed")
    }`,
  )
  notes()
  return { ok: true, lines }
})
