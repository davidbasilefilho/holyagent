import { randomUUID } from "node:crypto"
import {
  chmod,
  chown,
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, isAbsolute, join, posix, resolve, win32 } from "node:path"

import { Effect, Option, Schema } from "effect"

import {
  type Env,
  firstNonEmpty,
  homeDirectory,
  nativeEnvValue,
  nativeUserHome,
} from "../../../../core/src/setup/environment.ts"
import { reportSetupActivity, withSetupPhase } from "../../../../core/src/setup/progress.ts"
import type { ManagedSetupConflict } from "../../../../core/src/setup/report.ts"
import { Shell } from "../../../../core/src/setup/shell.ts"
import {
  type CodexAsset,
  CODEX_ASSET_VERSION,
  CODEX_MARKETPLACE,
  CODEX_PLUGIN,
  codexMarketplaceFiles,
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
const digest = (content: string) => Bun.CryptoHasher.hash("sha256", content, "hex")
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
const fail = (detail: string) => new StartupStageError({ detail })
const installCodex =
  "If Codex is already installed, put it on PATH. For a new installation, use the official stable release with `npm install -g @openai/codex@latest`, then rerun setup."
const updateCodex =
  "Check the official release with `npm view @openai/codex@latest version --registry=https://registry.npmjs.org/`. Update through your existing installation channel only if the release is stable and newer than your installed copy."
const managedCodexUnavailable =
  "Use the platform-provided CLI. Do not install or update Codex inside a managed environment."
const startCodex = (home: string) => {
  const prompt = "Restart Codex to use the settings in this profile."
  const note = " Setup does not start or change a session."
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
// An audited behavioral result for the experimental native delegation mode, not an installation
// requirement. Plugin API capability alone cannot establish enforcement of the native depth limit.
const verifiedRootOnlyRelease = "0.172.0"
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
  Effect.try({
    try: () => record(Bun.TOML.parse(content)),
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

// Read the actual prior profile, not a similarly named manifest in an arbitrary folder.
const priorMarketplaceProof = Effect.fn("priorCodexMarketplaceProof")(function* (market: string) {
  const oldHome = dirname(dirname(market))
  const expected = join(oldHome, CODEX_STARTUP_MARKETPLACE)
  if (!sameCodexMarketplacePath(expected, market)) return
  const prior = yield* resolvedLocalPath(yield* inside(oldHome, CODEX_STARTUP_MARKETPLACE))
  if (prior === undefined || !(yield* sameResolvedMarketplace(market, prior))) return
  const snapshot = yield* read(oldHome, receiptFile)
  if (snapshot === undefined) return
  const receipt = yield* receiptFor(snapshot)
  const current = codexMarketplaceFiles().map(({ path, content }) => ({
    path: join(CODEX_STARTUP_MARKETPLACE, path),
    content,
  }))
  const legacy = current.filter(({ path }, index) => index < 2 || legacySkillDigests.has(path))
  // Receipts use native join() for every directory, including holyagent/marketplace itself.
  // Normalize only for counting records, so alternate-spelled extras also cause refusal.
  // The ownership check below still requires each exact native key and matching file bytes.
  const recordedPaths = Object.keys(receipt.files).filter((path) =>
    path.replaceAll("\\", "/").startsWith(`${CODEX_STARTUP_MARKETPLACE}/`),
  )
  const installed = [current, legacy].find(
    (layout) =>
      recordedPaths.length === layout.length &&
      layout.every(({ path }) => Object.hasOwn(receipt.files, path)),
  )
  if (installed === undefined) return
  const catalog = installed[0]
  if (catalog === undefined || (yield* read(oldHome, catalog.path)) !== catalog.content) return
  const pluginRoot = join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent")
  yield* checkPluginTree(oldHome, pluginRoot, installed.slice(1), false)
  for (const { path } of installed) {
    const file = yield* read(oldHome, path)
    if (
      file === undefined ||
      !Object.hasOwn(receipt.files, path) ||
      digest(file) !== receipt.files[path]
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

const developerLine = /^developer_instructions = "(?:[^"\\\r\n]|\\.)*"$/m

const ownedInstruction = (asset: CodexAsset, before: string): boolean => {
  if (asset.path === "AGENTS.md") return true
  if (
    asset.path ===
    join(
      CODEX_STARTUP_MARKETPLACE,
      "plugins",
      "holyagent",
      "skills",
      "holyagent-workflow",
      "SKILL.md",
    )
  )
    return true
  const line = asset.content.match(developerLine)?.[0]
  return (
    asset.path.startsWith("agents/holyagent-") &&
    asset.path.endsWith(".toml") &&
    line !== undefined &&
    before.replace(developerLine, () => line) === asset.content
  )
}

const checkRootOnlyPolicy = Effect.fn("checkCodexSetupPolicy")(function* (
  current: Readonly<Record<string, unknown>>,
  wanted: Readonly<Record<string, unknown>>,
) {
  const currentAgents = record(current.agents)
  const wantedAgents = record(wanted.agents)
  const currentFeatures = record(current.features)
  const wantedFeatures = record(wanted.features)
  const foundV2 = record(currentFeatures.multi_agent_v2)
  const wantedV2 = record(wantedFeatures.multi_agent_v2)
  const v2Matches =
    foundV2.enabled === wantedV2.enabled &&
    foundV2.disable_native_tools === wantedV2.disable_native_tools
  if (
    currentAgents.enabled !== wantedAgents.enabled ||
    currentAgents.max_depth !== wantedAgents.max_depth ||
    currentFeatures.multi_agent === false ||
    currentFeatures.collab === false ||
    !v2Matches ||
    !same(current.model_catalog_json, wanted.model_catalog_json) ||
    (wantedAgents.enabled === true &&
      !same(
        record(currentFeatures.code_mode).direct_only_tool_namespaces,
        record(wantedFeatures.code_mode).direct_only_tool_namespaces,
      ))
  )
    return yield* fail(
      "Existing Codex delegation settings do not match this mode. Use a separate --codex-home, or keep its original --root-only-catalog. Nothing was written.",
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

const replaceWindowsConfig = Effect.fn("replaceWindowsCodexConfig")(function* (
  path: string,
  staged: string,
  backup: string,
  content: string,
  stillExpected: Effect.Effect<boolean, StartupStageError>,
  created: () => void,
) {
  if (process.arch !== "x64" && process.arch !== "arm64") return false
  const ffi = yield* Effect.tryPromise(() => import("bun:ffi")).pipe(Effect.option)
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

const migrateDelegation = Effect.fn("migrateManagedCodexDelegation")(function* (
  home: string,
  before: string,
  content: string,
) {
  const name = "config.toml"
  const lockPath = yield* inside(home, delegationLock)
  const path = yield* inside(home, name)
  yield* Effect.acquireUseRelease(
    io(lockPath, () => open(lockPath, "wx", 0o600)).pipe(
      Effect.mapError(() =>
        fail(
          "Could not lock this Codex profile's delegation migration; kept config.toml unchanged.",
        ),
      ),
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
          (!windows && (process.getuid?.() !== original.uid || (original.mode & 0o077) !== 0))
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
            yield* io(path, () => rename(next, path))
            return
          }
          // Supply a sibling backup so a failed ReplaceFileW cannot consume the old config.
          const backup = `${path}.${randomUUID()}.holyagent-backup`
          if (
            yield* replaceWindowsConfig(path, next, backup, content, sameFile(), () => {
              created = true
            })
          ) {
            yield* io(backup, () => rm(backup, { force: true }))
            return
          }
          const retained = yield* statOptional(backup)
          if (retained?.isFile() === true && !retained.isSymbolicLink()) {
            if (
              (yield* statOptional(path)) === undefined &&
              (yield* io(backup, () => readFile(backup, "utf8"))) === before
            )
              yield* io(path, () => link(backup, path)).pipe(Effect.ignore)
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
) {
  if (expected === content) return
  const path = yield* inside(home, relativePath)
  yield* io(path, () => mkdir(dirname(path), { recursive: true }))
  if ((yield* read(home, relativePath)) !== expected)
    return yield* fail(`Profile changed during setup: ${path}`)
  if (expected === undefined) {
    yield* io(path, () => writeFile(path, content, { flag: "wx", mode: 0o600 }))
    return
  }
  const next = `${path}.${randomUUID()}.tmp`
  yield* io(path, () => writeFile(next, content, { flag: "wx", mode: 0o600 }))
  yield* Effect.gen(function* () {
    if ((yield* read(home, relativePath)) !== expected)
      return yield* fail(`Profile changed during setup: ${path}`)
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
  if (beforeConfig !== undefined && rootOnlyPolicy !== undefined)
    yield* checkRootOnlyPolicy(settings, rootOnlyPolicy)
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
      : yield* receiptFor(beforeReceipt)
  const legacyEdit =
    beforeConfig === undefined || rootOnlyPolicy !== undefined
      ? undefined
      : yield* managedDelegationEdit(beforeConfig, settings)
  let migration: { readonly before: string; readonly after: string } | undefined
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
      migration = { before: beforeConfig, after: legacyEdit }
  }
  const assets = yield* Effect.forEach(
    desired.filter(({ path }) => path !== "config.toml"),
    (asset) =>
      Effect.gen(function* () {
        const before = yield* read(home, asset.path)
        const previousDigest = receipt.files[asset.path]
        const beforeDigest = before === undefined ? undefined : digest(before)
        const edited =
          before !== undefined &&
          before !== asset.content &&
          beforeDigest !== previousDigest &&
          beforeDigest !== legacySkillDigests.get(asset.path) &&
          before !== legacy.find(({ path }) => path === asset.path)?.content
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
        return { ...asset, before, conflict }
      }),
  )
  const sourceRoot = join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent")
  const pluginAssets = assets.filter(({ path }) => path.startsWith(sourceRoot))
  yield* checkPluginTree(home, sourceRoot, pluginAssets, false)
  const receiptText = (preserveDelegation: boolean) =>
    `${JSON.stringify(
      {
        version: 1,
        files: Object.fromEntries(assets.map(({ path, content }) => [path, digest(content)])),
        ...(preserveDelegation ? { preserveDelegation: true } : {}),
      },
      null,
      2,
    )}\n`
  // A new receipt must not make an originally unowned config eligible on the next run.
  const nextReceipt = receiptText(migration === undefined)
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
      migration?.after,
      assets.map(({ path, before, content }) => [path, before, content]),
    ]),
  )
  if (options.expectedPlan !== undefined && options.expectedPlan !== fingerprint)
    return yield* fail("The Codex profile changed after review. Open setup and review it again.")
  const lines = [
    `~ Codex home: ${home}`,
    `~ Startup: ${rootOnlyPolicy === undefined ? "native Codex delegation settings preserved (availability not verified)" : "configured for native V1 root-only (depth one); no live session checked"}`,
    ...(options.dryRun && Option.isNone(native)
      ? [`~ Codex CLI: not on PATH. ${missingNative}`]
      : []),
    ...(beforeConfig === undefined
      ? [
          "+ Codex config: initialize the selected profile",
          ...(options.dryRun && freshProfile && rootOnlyPolicy === undefined
            ? [
                "~ Codex config: the optional question input is enabled only for a fresh config on verified Codex 0.172.0.",
              ]
            : []),
        ]
      : ["= Codex config: keeping existing settings"]),
    ...(migration !== undefined && options.dryRun
      ? [
          "+ Codex delegation: would remove only the two legacy HolyAgent disable settings after verifying Codex 0.172.0",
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
      .map(({ path }) => `+ Codex asset: ${path}`),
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
          "~ Codex skills: this profile disables automatic skill listings. HolyAgent workflow will not be listed in the prompt under this setting.",
        ]
      : []),
    options.managedCloud
      ? "~ Profile setup does not change a running managed session. Verify the configured profile and skills in a fresh managed task."
      : `~ ${startCodex(home)}`,
  ]
  const managedConflicts: ReadonlyArray<ManagedSetupConflict> = assets
    .filter(({ conflict }) => conflict)
    .map(({ path }) => ({
      file: join(home, path),
      detail:
        "Edited since setup. Replace with the bundled instructions and save a copy of the current file.",
    }))
  if (options.dryRun)
    return {
      ok: true,
      lines,
      fingerprint,
      ...(managedConflicts.length > 0 ? { managedConflicts } : {}),
    }
  const backups: string[] = []
  let relinked = false
  let nativeRelease: string | undefined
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
        if (rootOnlyPolicy !== undefined && nativeRelease !== verifiedRootOnlyRelease)
          return yield* fail(
            `Codex ${nativeRelease} supports plugin setup, but native root-only delegation has not been verified on this build. Remove --root-only-catalog to keep this profile's native delegation settings. No profile files were changed.`,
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
          for (const asset of assets)
            if ((yield* read(home, asset.path)) !== asset.before)
              return yield* fail(
                `Profile changed during setup: ${join(home, asset.path)}. Review it again.`,
              )
        yield* io(home, () => mkdir(home, { recursive: true, mode: 0o700 }))
        if (beforeConfig === undefined) {
          const questions =
            freshProfile &&
            rootOnlyPolicy === undefined &&
            nativeRelease === verifiedRootOnlyRelease
          yield* store(
            home,
            "config.toml",
            undefined,
            questions ? auditableCodexQuestionConfig : config,
          )
          if (questions)
            lines.push("+ Codex config: enabled question input for this new Codex 0.172.0 profile")
        }
        for (const asset of assets) {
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
        yield* store(home, receiptFile, beforeReceipt, nextReceipt)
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
              if (nativeRelease !== verifiedRootOnlyRelease) {
                lines.push(
                  `~ Codex delegation: kept legacy settings in this profile. Automatic repair was verified only for Codex ${verifiedRootOnlyRelease}, not ${nativeRelease}.`,
                )
                return
              }
              const marked = receiptText(true)
              const changed = yield* Effect.result(
                Effect.gen(function* () {
                  yield* store(home, receiptFile, nextReceipt, marked)
                  yield* migrateDelegation(home, migration.before, migration.after).pipe(
                    Effect.onError(() =>
                      store(home, receiptFile, marked, nextReceipt).pipe(Effect.ignore),
                    ),
                  )
                }).pipe(Effect.uninterruptible),
              )
              if (changed._tag === "Failure") {
                lines.push(`~ Codex delegation: ${changed.failure.detail}`)
                return
              }
              lines.push(
                "+ Codex delegation: removed the two legacy HolyAgent disable settings in this profile. Restart Codex to use native settings. Live delegation was not verified.",
              )
            }),
          },
        ]),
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
        if (backups.length > 0) detail.push(`Backups: ${backups.join(", ")}`)
        return yield* fail(detail.join("\n"))
      }),
    ),
  )
  return { ok: true, lines, fingerprint }
})
