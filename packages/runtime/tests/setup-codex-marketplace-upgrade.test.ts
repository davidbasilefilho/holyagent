import { dlopen, FFIType, type Pointer, ptr, read, toArrayBuffer } from "bun:ffi"
import { expect, test } from "bun:test"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { chmod, lstat, readdir, realpath, rm, symlink } from "node:fs/promises"
import { dirname, join, sep } from "node:path"

import { Effect } from "effect"

import { SetupProgress, type SetupProgressUpdate } from "../../core/src/setup/progress.ts"
import { SKILL_CATEGORIES } from "../src/instructions/skills.ts"
import {
  CODEX_ASSET_VERSION,
  CODEX_MARKETPLACE,
  CODEX_PLUGIN,
  codexHolyAgentOnlyMarketplaceFiles,
  codexTwoCategoryMarketplaceFiles,
} from "../src/setup/codex/assets.ts"
import {
  type CodexSetupOptions,
  sameCodexMarketplacePath,
  setupCodex,
} from "../src/setup/codex/setup.ts"
import {
  auditableCodexQuestionConfig,
  CODEX_STARTUP_MARKETPLACE,
  codexStartupConfig,
  codexStartupFiles,
  legacyDirectCodexStartupConfig,
  StartupStageError,
} from "../src/setup/codex/startup.ts"
import { Shell, type ShellResult } from "../src/setup/shell.ts"
import { fakeShell, scratch } from "./setup-fixture.ts"

const marketAt = (home: string) => join(home, CODEX_STARTUP_MARKETPLACE)
const configAt = (home: string) => join(home, "config.toml")
const receiptAt = (home: string) => join(home, "holyagent", "setup-v1.json")
const pluginCache = (home: string) =>
  join(home, "plugins", "cache", CODEX_MARKETPLACE, "holyagent", CODEX_ASSET_VERSION)
const sourceTree = join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent")
const manifestAt = (market: string) => join(market, ".agents", "plugins", "marketplace.json")
const pluginSection = "[plugins." + JSON.stringify(CODEX_PLUGIN) + "]\nenabled = true\n"
// What setup appends to an existing config.toml so the commands Codex runs see the host.
const hostTable = '\n[shell_environment_policy.set]\nHOLYAGENT_HOST = "codex"\n'
const marketSection = (source: string, type = "local", literal = false) =>
  "[marketplaces." +
  JSON.stringify(CODEX_MARKETPLACE) +
  "]\nsource = " +
  (literal ? "'" + source + "'" : JSON.stringify(source)) +
  "\nsource_type = " +
  JSON.stringify(type) +
  "\n"
const extraSettings =
  '# Existing native choices\n[notice]\nhide_full_access_warning = true\n\n[marketplaces."unrelated"]\nsource = "https://example.invalid/other"\nsource_type = "git"\n'
const pluginList = ["plugin", "list", "--marketplace", CODEX_MARKETPLACE, "--json"]
const helpProbes = [
  ["plugin", "marketplace", "add", "--help"],
  ["plugin", "add", "--help"],
  ["plugin", "list", "--help"],
]
const preflight = [["--version"], ...helpProbes]
const preflightLines = preflight.map((args) => ["codex", ...args].join(" "))
const helpOutput: Readonly<Record<string, string>> = {
  "codex plugin marketplace add --help":
    "Usage: codex plugin marketplace add [OPTIONS] <SOURCE>\n\nOptions:\n      --json  Print machine-readable output\n",
  "codex plugin add --help":
    "Usage: codex plugin add [OPTIONS] <PLUGIN>\n\nOptions:\n      --json  Print machine-readable output\n",
  "codex plugin list --help":
    "Usage: codex plugin list [OPTIONS]\n\nOptions:\n      --marketplace <NAME>  Marketplace name\n      --json  Print machine-readable output\n",
}
const sourceFrom = (config: string) => {
  const value = Bun.TOML.parse(config) as {
    marketplaces?: Record<string, { source?: unknown }>
  }
  const source = value.marketplaces?.[CODEX_MARKETPLACE]?.source
  if (typeof source !== "string") throw new Error("Expected the native marketplace source")
  return source
}

const profile = async (
  root: string,
  name: string,
  options: {
    readonly onNativeVersion?: () => void
    readonly failedInstall?: () => void
    readonly version?: string
    readonly missingCodex?: boolean
    readonly overrides?: Readonly<Record<string, Partial<ShellResult>>>
    readonly onProgress?: (update: SetupProgressUpdate) => void
  } = {},
) => {
  const home = join(root, name)
  const market = marketAt(home)
  const config = configAt(home)
  const onProgress = options.onProgress
  const assets = await Effect.runPromise(codexStartupFiles(home))
  const shell = fakeShell({
    commands: options.missingCodex === true ? [] : ["codex"],
    respond: (line) => {
      const override = options.overrides?.[line]
      if (override !== undefined) return override
      if (line === "codex --version") {
        options.onNativeVersion?.()
        return { stdout: "codex-cli " + (options.version ?? "0.172.0") + "\n" }
      }
      const help = helpOutput[line]
      if (help !== undefined) return { stdout: help }
      const append = (text: string) =>
        writeFileSync(config, readFileSync(config, "utf8") + "\n" + text)
      if (line === "codex plugin marketplace add " + market + " --json") {
        append(marketSection(market))
        return { stdout: JSON.stringify({ marketplaceName: CODEX_MARKETPLACE }) }
      }
      if (line === "codex plugin add " + CODEX_PLUGIN + " --json") {
        expect(sourceFrom(readFileSync(config, "utf8"))).toBe(market)
        if (options.failedInstall !== undefined) {
          options.failedInstall()
          return { exitCode: 1, stderr: "Fixture refused plugin install" }
        }
        for (const { path, content } of assets) {
          if (!path.startsWith(sourceTree + "/") && !path.startsWith(sourceTree + "\\")) continue
          const target = join(pluginCache(home), path.slice(sourceTree.length + 1))
          mkdirSync(dirname(target), { recursive: true })
          writeFileSync(target, content)
        }
        if (!readFileSync(config, "utf8").includes(pluginSection)) append(pluginSection)
        return { stdout: JSON.stringify({ pluginId: CODEX_PLUGIN, version: CODEX_ASSET_VERSION }) }
      }
      if (line === ["codex", ...pluginList].join(" "))
        return {
          stdout: JSON.stringify({
            installed: [{ pluginId: CODEX_PLUGIN, enabled: true, version: CODEX_ASSET_VERSION }],
          }),
        }
      throw new Error("Unexpected native Codex operation: " + line)
    },
  })
  const apply = (options: Partial<Omit<CodexSetupOptions, "home">> = {}) =>
    Effect.runPromise(
      setupCodex({ HOME: root }, { home, dryRun: false, ...options }).pipe(
        Effect.provide(shell.layer),
        Effect.provideService(SetupProgress, onProgress),
      ),
    )
  return { home, market, config, shell, apply }
}

const files = async (directory: string) => {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true })
  return Object.fromEntries(
    await Promise.all(
      entries
        .filter((entry) => entry.isFile())
        .map(async ({ parentPath, name }) => {
          const path = join(parentPath, name)
          return [path.slice(directory.length + 1), await Bun.file(path).text()] as const
        }),
    ),
  )
}

const settledCalls = [...preflight, pluginList]

const earlierVersion = "0.4.0-dev.earlier"
const earlierSkills = new Set(["holyagent-workflow", "hillclimb-iteration", "instruction-writing"])
const seedThreeSkillMarketplace = async (home: string) => {
  const owned: Record<string, string> = {}
  const earlierCache = join("plugins", "cache", CODEX_MARKETPLACE, "holyagent", earlierVersion)
  const retired = async (fixture: string) =>
    (await Bun.file(new URL(`./fixtures/${fixture}.md`, import.meta.url)).text()).replaceAll(
      "\r\n",
      "\n",
    )
  // Both skills are retired: the earlier layouts held them, the current marketplace does not, and
  // those layouts shipped no standalone plugins.
  const market = [
    ...codexHolyAgentOnlyMarketplaceFiles(earlierVersion),
    {
      path: "plugins/holyagent/skills/hillclimb-iteration/SKILL.md",
      content: await retired("retired-codex-hillclimb"),
    },
    {
      path: "plugins/holyagent/skills/holyagent-workflow/SKILL.md",
      content: await retired("retired-codex-holyagent-workflow"),
    },
  ]
  for (const { path, content } of market) {
    const skill = /^plugins\/holyagent\/skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1]
    const plugin = "plugins/holyagent/"
    const isManifest = path === `${plugin}.codex-plugin/plugin.json`
    if (path.startsWith(plugin) && !isManifest && !earlierSkills.has(skill ?? "")) continue
    const prior =
      skill === undefined || skill === "hillclimb-iteration" || skill === "holyagent-workflow"
        ? content
        : `# Earlier ${skill} fixture\n`
    const target = join(CODEX_STARTUP_MARKETPLACE, path)
    await Bun.write(join(home, target), prior)
    owned[target] = Bun.CryptoHasher.hash("sha256", prior, "hex")
    if (path.startsWith(plugin))
      await Bun.write(join(home, earlierCache, path.slice(plugin.length)), prior)
  }
  expect(Object.keys(owned)).toHaveLength(5)
  await Bun.write(receiptAt(home), JSON.stringify({ version: 1, files: owned }))
  return join(home, earlierCache)
}

test("a receipt-backed three-skill source can be upgraded without touching its earlier cache", async () => {
  const fixture = await scratch("holyagent-codex-earlier-source-")
  try {
    const root = await realpath(fixture.directory)
    const p = await profile(root, "current profile")
    const oldCache = await seedThreeSkillMarketplace(p.home)
    const priorCache = await files(oldCache)
    const original =
      codexStartupConfig() +
      "\n" +
      extraSettings +
      "\n" +
      marketSection(p.market) +
      "\n" +
      pluginSection
    await Bun.write(p.config, original)
    expect(await p.apply()).toMatchObject({ ok: true })
    expect(await Bun.file(p.config).text()).toBe(original + hostTable)
    expect(await files(oldCache)).toEqual(priorCache)
    expect(Object.keys(await files(pluginCache(p.home))).length).toBeGreaterThan(4)
  } finally {
    await fixture.remove()
  }
})

test("an exact earlier marketplace layout can be relinked and is no longer owned if any skill changes", async () => {
  const fixture = await scratch("holyagent-codex-earlier-relink-")
  try {
    const root = await realpath(fixture.directory)
    const old = await profile(root, "earlier profile")
    await seedThreeSkillMarketplace(old.home)
    const before = await files(old.home)
    const p = await profile(root, "current profile")
    const original = codexStartupConfig() + "\n" + extraSettings + "\n" + marketSection(old.market)
    await Bun.write(p.config, original)
    const plan = await p.apply({ dryRun: true })
    expect(plan.lines.join("\n")).toContain("relink the verified HolyAgent marketplace")
    expect(await Bun.file(p.config).text()).toBe(original)
    expect(await files(old.home)).toEqual(before)
    const originalReceipt = await Bun.file(receiptAt(old.home)).text()
    const receipt = JSON.parse(originalReceipt) as { files: Record<string, string> }
    const canonical = Object.keys(receipt.files).find((path) => path.endsWith("marketplace.json"))!
    const alternate =
      process.platform === "win32"
        ? canonical.replaceAll("\\", "/")
        : canonical.replaceAll("/", "\\")
    expect(alternate).not.toBe(canonical)
    await Bun.write(
      receiptAt(old.home),
      JSON.stringify({
        ...receipt,
        files: { ...receipt.files, [alternate]: receipt.files[canonical] },
      }),
    )
    await expect(p.apply({ dryRun: true })).rejects.toMatchObject({
      detail: expect.stringContaining("different marketplace named"),
    })
    await Bun.write(receiptAt(old.home), originalReceipt)
    const workflow = join(
      old.market,
      "plugins",
      "holyagent",
      "skills",
      "holyagent-workflow",
      "SKILL.md",
    )
    await Bun.write(workflow, "An unverified edit\n")
    await expect(p.apply({ expectedPlan: plan.fingerprint })).rejects.toMatchObject({
      detail: expect.stringContaining("different marketplace named"),
    })
    expect(await Bun.file(p.config).text()).toBe(original)
    expect(await Bun.file(workflow).text()).toBe("An unverified edit\n")
    expect(p.shell.calls).toEqual([])
  } finally {
    await fixture.remove()
  }
})

test("an earlier layout whose retired workflow skill matches its receipt but no shipped digest is not owned", async () => {
  const fixture = await scratch("holyagent-codex-retired-workflow-")
  try {
    const root = await realpath(fixture.directory)
    const old = await profile(root, "earlier profile")
    await seedThreeSkillMarketplace(old.home)
    const p = await profile(root, "current profile")
    const original = codexStartupConfig() + "\n" + extraSettings + "\n" + marketSection(old.market)
    await Bun.write(p.config, original)
    expect((await p.apply({ dryRun: true })).lines.join("\n")).toContain(
      "relink the verified HolyAgent marketplace",
    )
    // The receipt is rewritten to the edited file, so only the shipped digests can tell it apart.
    const edited = "A workflow skill nobody shipped\n"
    await Bun.write(
      join(old.market, "plugins", "holyagent", "skills", "holyagent-workflow", "SKILL.md"),
      edited,
    )
    const receipt = JSON.parse(await Bun.file(receiptAt(old.home)).text()) as {
      files: Record<string, string>
    }
    const entry = Object.keys(receipt.files).find((path) => path.includes("holyagent-workflow"))!
    receipt.files[entry] = Bun.CryptoHasher.hash("sha256", edited, "hex")
    await Bun.write(receiptAt(old.home), JSON.stringify(receipt))
    await expect(p.apply({ dryRun: true })).rejects.toMatchObject({
      detail: expect.stringContaining("different marketplace named"),
    })
    expect(await Bun.file(p.config).text()).toBe(original)
  } finally {
    await fixture.remove()
  }
})

test("native Windows literal TOML path aliases resolve to the same local marketplace, not UNC or unrelated paths", () => {
  const normal = "C:\\Fixture User\\Codex Profile\\holyagent\\marketplace"
  const native = "\\\\?\\C:\\Fixture User\\Codex Profile\\holyagent\\marketplace"
  const parsed = sourceFrom(marketSection(native, "local", true))
  expect(parsed).toBe(native)
  expect(sameCodexMarketplacePath(parsed, normal, "win32")).toBe(true)
  expect(
    sameCodexMarketplacePath(parsed, normal.toLowerCase().replaceAll("\\", "/"), "win32"),
  ).toBe(true)
  expect(
    sameCodexMarketplacePath(parsed, normal.replace("Codex Profile", "Another Profile"), "win32"),
  ).toBe(false)
  expect(sameCodexMarketplacePath("\\\\?\\UNC\\server\\share\\marketplace", normal, "win32")).toBe(
    false,
  )
  expect(sameCodexMarketplacePath("C:holyagent\\marketplace", normal, "win32")).toBe(false)
  const parentAlias = native.replace(
    "holyagent\\marketplace",
    "holyagent\\another\\..\\marketplace",
  )
  expect(sameCodexMarketplacePath(parentAlias, normal, "win32")).toBe(false)
  const mixedExtended = native.replace("\\holyagent\\", "/holyagent\\")
  expect(sameCodexMarketplacePath(mixedExtended, normal, "win32")).toBe(false)
  for (const name of ["Codex Profile.", "Codex Profile "]) {
    const ambiguous = normal.replace("Codex Profile", name)
    expect(sameCodexMarketplacePath(ambiguous, ambiguous, "win32")).toBe(false)
  }
})

test.each(["/fixture/./holyagent/marketplace", "/fixture/elsewhere/../holyagent/marketplace"])(
  "POSIX source %s is not accepted as a lexical alias",
  (source) => {
    expect(sameCodexMarketplacePath(source, "/fixture/holyagent/marketplace", "linux")).toBe(false)
  },
)

test("fresh Codex setup previews without mutations, then registers and checks one native plugin", async () => {
  const fixture = await scratch("holyagent-codex-fresh-marketplace-")
  try {
    const root = await realpath(fixture.directory)
    const p = await profile(root, "new profile")
    const { fingerprint } = await p.apply({ dryRun: true })
    expect(p.shell.calls).toEqual([])
    await expect(readdir(p.home)).rejects.toMatchObject({ code: "ENOENT" })
    expect(await p.apply({ expectedPlan: fingerprint })).toMatchObject({ ok: true })
    expect(p.shell.calls.map(({ args }) => args)).toEqual([
      ...preflight,
      ["plugin", "marketplace", "add", p.market, "--json"],
      ["plugin", "add", CODEX_PLUGIN, "--json"],
      pluginList,
    ])
    const probeHomes = p.shell.calls.slice(1, preflight.length).map(({ env }) => env?.CODEX_HOME)
    expect(new Set(probeHomes).size).toBe(1)
    const probeHome = probeHomes[0]
    expect(probeHome).toBeString()
    expect(probeHome).not.toBe(p.home)
    if (probeHome === undefined) throw new Error("Expected an isolated capability-probe profile")
    await expect(readdir(probeHome)).rejects.toMatchObject({ code: "ENOENT" })
    expect(
      p.shell.calls.slice(preflight.length).every(({ env }) => env?.CODEX_HOME === p.home),
    ).toBe(true)
    expect(await Bun.file(receiptAt(p.home)).exists()).toBe(true)
    expect(await Bun.file(manifestAt(p.market)).exists()).toBe(true)
    const config = Bun.TOML.parse(await Bun.file(p.config).text())
    expect(config).toMatchObject({ features: { default_mode_request_user_input: true } })
    expect(config).not.toHaveProperty("features.context_management")
    expect(config).not.toHaveProperty("agents")
    expect(config).not.toHaveProperty("model")
    const first = await files(p.home)
    p.shell.calls.length = 0
    expect(await p.apply()).toMatchObject({ ok: true })
    expect(p.shell.calls.map(({ args }) => args)).toEqual(settledCalls)
    expect(await files(p.home)).toEqual(first)
  } finally {
    await fixture.remove()
  }
})

test.each(["0.172.0-alpha.2", "0.180.1", "1.3.0"])(
  "Codex %s can install when all required native commands and flags are available",
  async (version) => {
    const fixture = await scratch("holyagent-codex-compatible-version-")
    try {
      const p = await profile(await realpath(fixture.directory), "fresh profile", { version })
      expect(await p.apply()).toMatchObject({ ok: true })
      const config = Bun.TOML.parse(await Bun.file(p.config).text())
      // Question input follows the minimum audited release: prereleases stay out, newer stable in.
      if (version.includes("-")) expect(config).not.toHaveProperty("features")
      else expect(config).toMatchObject({ features: { default_mode_request_user_input: true } })
      expect(p.shell.calls.map(({ args }) => args)).toEqual([
        ...preflight,
        ["plugin", "marketplace", "add", p.market, "--json"],
        ["plugin", "add", CODEX_PLUGIN, "--json"],
        pluginList,
      ])
    } finally {
      await fixture.remove()
    }
  },
)

const capabilityFailures = [
  ["an invalid CLI version banner", { "codex --version": { stdout: "codex-cli 0.180\n" } }],
  [
    "an unknown marketplace command",
    { "codex plugin marketplace add --help": { exitCode: 2, stderr: "unrecognized subcommand" } },
  ],
  [
    "generic fallback help for a missing command",
    { "codex plugin marketplace add --help": { stdout: "Usage: codex [OPTIONS]\n      --json\n" } },
  ],
  [
    "missing JSON support on plugin add",
    { "codex plugin add --help": { stdout: "Usage: codex plugin add [OPTIONS] <PLUGIN>\n" } },
  ],
  [
    "missing marketplace selection on plugin list",
    {
      "codex plugin list --help": { stdout: "Usage: codex plugin list [OPTIONS]\n      --json\n" },
    },
  ],
] as const

test.each(capabilityFailures)(
  "%s stops setup before files, without attempting a CLI upgrade",
  async (_scenario, overrides) => {
    const fixture = await scratch("holyagent-codex-missing-capability-")
    try {
      const p = await profile(await realpath(fixture.directory), "existing profile", {
        version: "0.172.0-alpha.2",
        overrides,
      })
      const saved = codexStartupConfig() + "\n" + extraSettings
      await Bun.write(p.config, saved)
      const { fingerprint } = await p.apply({ dryRun: true })
      expect(p.shell.calls).toEqual([])
      const error = await p.apply({ expectedPlan: fingerprint }).then(
        () => {
          throw new Error("Expected the incompatible Codex CLI to be refused")
        },
        (failure: unknown) => failure,
      )
      if (!(error instanceof StartupStageError))
        throw new Error("Expected a Codex setup diagnostic")
      expect(error.detail).toContain(
        "npm view @openai/codex@latest version --registry=https://registry.npmjs.org/",
      )
      expect(error.detail).toContain(
        "Update through your existing installation channel only if the release is stable and newer",
      )
      expect(error.detail).not.toContain("npm install -g")
      if (_scenario !== "an invalid CLI version banner")
        expect(error.detail).toContain("Detected Codex 0.172.0-alpha.2.")
      expect(p.shell.calls.length).toBeGreaterThan(0)
      for (const call of p.shell.calls) expect(preflightLines).toContain(call.line)
      for (const call of p.shell.calls.filter(({ args }) => args.includes("--help"))) {
        const probeHome = call.env?.CODEX_HOME
        expect(probeHome).not.toBe(p.home)
        if (probeHome === undefined)
          throw new Error("Expected an isolated capability-probe profile")
        await expect(readdir(probeHome)).rejects.toMatchObject({ code: "ENOENT" })
      }
      expect(await files(p.home)).toEqual({ "config.toml": saved })
    } finally {
      await fixture.remove()
    }
  },
)

test("missing Codex suggests a manual install, and preview still works", async () => {
  const fixture = await scratch("holyagent-codex-missing-cli-")
  try {
    const p = await profile(await realpath(fixture.directory), "not created", {
      missingCodex: true,
    })
    expect(await p.apply({ dryRun: true })).toMatchObject({ ok: true })
    await expect(p.apply()).rejects.toMatchObject({
      detail: expect.stringContaining("npm install -g @openai/codex@latest"),
    })
    expect(p.shell.calls).toEqual([])
    await expect(readdir(p.home)).rejects.toMatchObject({ code: "ENOENT" })
  } finally {
    await fixture.remove()
  }
})

test("a filesystem alias of the same marketplace is kept without registration", async () => {
  const fixture = await scratch("holyagent-codex-market-alias-")
  try {
    const root = await realpath(fixture.directory)
    const p = await profile(root, "profile")
    await p.apply()
    const alias = join(root, "same marketplace by alias")
    await symlink(p.market, alias, process.platform === "win32" ? "junction" : "dir")
    expect(await realpath(alias)).toBe(await realpath(p.market))
    const before = (await Bun.file(p.config).text()).replace(
      marketSection(p.market),
      marketSection(alias),
    )
    await Bun.write(p.config, before)
    p.shell.calls.length = 0
    const { fingerprint } = await p.apply({ dryRun: true })
    expect(await p.apply({ expectedPlan: fingerprint })).toMatchObject({ ok: true })
    expect(await Bun.file(p.config).text()).toBe(before)
    expect(p.shell.calls.map(({ args }) => args)).toEqual(settledCalls)
  } finally {
    await fixture.remove()
  }
})

test.skipIf(process.platform !== "win32")(
  "native Windows registration with case, separators and a literal extended local path stays unchanged",
  async () => {
    const fixture = await scratch("holyagent-codex-win-market-alias-")
    try {
      const root = await realpath(fixture.directory)
      const p = await profile(root, "Mixed Case Profile")
      await p.apply()
      const original = await Bun.file(p.config).text()
      for (const alternate of [
        p.market.toUpperCase(),
        p.market.replaceAll("\\", "/"),
        "\\\\?\\" + p.market.toLowerCase(),
      ]) {
        const before = original.replace(
          marketSection(p.market),
          marketSection(alternate, "local", true),
        )
        expect(before).not.toBe(original)
        await Bun.write(p.config, before)
        p.shell.calls.length = 0
        const { fingerprint } = await p.apply({ dryRun: true })
        expect(await p.apply({ expectedPlan: fingerprint })).toMatchObject({ ok: true })
        expect(await Bun.file(p.config).text()).toBe(before)
        expect(p.shell.calls.map(({ args }) => args)).toEqual(settledCalls)
      }
    } finally {
      await fixture.remove()
    }
  },
)

test.each(["current", "0.5.1", "two-category", "dev-build", "three-skill", "previous-way"])(
  "a verified %s HolyAgent marketplace is relinked without changing its profile or unrelated settings",
  async (catalog) => {
    const fixture = await scratch("holyagent-codex-move-marketplace-")
    try {
      const root = await realpath(fixture.directory)
      const old = await profile(root, "previous profile")
      await old.apply()
      if (catalog === "0.5.1") {
        // The release that still had the skills `delivery` and `gui-design` replaced.
        const receipt = (await Bun.file(receiptAt(old.home)).json()) as {
          files: Record<string, string>
        }
        const changes = [
          { added: ["delivery"], dropped: ["babysit", "version-control"], plugin: "delivery" },
          {
            added: ["common-design", "gui-design"],
            dropped: ["desktop-design", "mobile-design", "web-design"],
            plugin: "design",
          },
        ]
        for (const { added, dropped, plugin } of changes.flatMap((change) => [
          change,
          { ...change, plugin: "holyagent" },
        ])) {
          const skills = join(CODEX_STARTUP_MARKETPLACE, "plugins", plugin, "skills")
          for (const name of added) {
            await rm(join(old.home, skills, name), { recursive: true })
            for (const path of Object.keys(receipt.files))
              if (path.startsWith(`${join(skills, name)}${sep}`)) delete receipt.files[path]
          }
          for (const name of dropped) {
            const path = join(skills, name, "SKILL.md")
            await Bun.write(join(old.home, path), "earlier\n")
            receipt.files[path] = Bun.CryptoHasher.hash("sha256", "earlier\n", "hex")
          }
        }
        await Bun.write(receiptAt(old.home), JSON.stringify(receipt))
      } else if (catalog === "two-category") {
        // The first dev builds shipped the HolyAgent plugin without its setup skill, the design
        // plugin without dev-server and the iteration plugin; delivery and prompting came later.
        const receipt = (await Bun.file(receiptAt(old.home)).json()) as {
          files: Record<string, string>
        }
        const [listing] = codexTwoCategoryMarketplaceFiles()
        if (listing === undefined) throw new Error("Expected the dev build marketplace manifest")
        const plugins = join(CODEX_STARTUP_MARKETPLACE, "plugins")
        const later = [
          join(plugins, "holyagent", "skills", "setup"),
          join(plugins, "design", "skills", "dev-server"),
          ...SKILL_CATEGORIES.filter(({ name }) => !["design", "iteration"].includes(name)).map(
            ({ name }) => join(plugins, name),
          ),
        ]
        for (const directory of later) {
          await rm(join(old.home, directory), { recursive: true })
          for (const path of Object.keys(receipt.files))
            if (path.startsWith(`${directory}${sep}`)) delete receipt.files[path]
        }
        const listed = join(CODEX_STARTUP_MARKETPLACE, listing.path)
        await Bun.write(join(old.home, listed), listing.content)
        receipt.files[listed] = Bun.CryptoHasher.hash("sha256", listing.content, "hex")
        await Bun.write(receiptAt(old.home), JSON.stringify(receipt))
      } else if (catalog !== "current") {
        const receipt = (await Bun.file(receiptAt(old.home)).json()) as {
          files: Record<string, string>
        }
        const source = join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent", "skills")
        // Every earlier layout shipped the HolyAgent plugin alone: drop the standalone plugins and
        // list the one plugin again in the marketplace manifest.
        const plugins = join(CODEX_STARTUP_MARKETPLACE, "plugins")
        for (const { name } of SKILL_CATEGORIES) {
          await rm(join(old.home, plugins, name), { recursive: true })
          for (const path of Object.keys(receipt.files))
            if (path.startsWith(`${join(plugins, name)}${sep}`)) delete receipt.files[path]
        }
        // The setup skill is newer than every earlier layout, which is why the dev build lacks it.
        const setup = join(source, "setup", "SKILL.md")
        await rm(join(old.home, source, "setup"), { recursive: true })
        delete receipt.files[setup]
        const [listing] = codexHolyAgentOnlyMarketplaceFiles()
        if (listing === undefined) throw new Error("Expected the earlier marketplace manifest")
        const listed = join(CODEX_STARTUP_MARKETPLACE, listing.path)
        await Bun.write(join(old.home, listed), listing.content)
        receipt.files[listed] = Bun.CryptoHasher.hash("sha256", listing.content, "hex")
        if (catalog !== "dev-build") {
          const names =
            catalog === "three-skill"
              ? ["instruction-writing"]
              : ["babysit", "hillclimb", "instruction-writing"]
          if (catalog === "previous-way") {
            const babysit = join(source, "babysit", "SKILL.md")
            await Bun.write(join(old.home, babysit), "earlier\n")
            receipt.files[babysit] = Bun.CryptoHasher.hash("sha256", "earlier\n", "hex")
          }
          const keep = new Set(names.map((name) => join(source, name, "SKILL.md")))
          for (const path of Object.keys(receipt.files)) {
            if (!path.startsWith(`${source}${sep}`) || keep.has(path)) continue
            await rm(join(old.home, path))
            delete receipt.files[path]
          }
          // Remove only emptied synthetic skill folders; a support file is still checked above.
          for (const name of await readdir(join(old.home, source))) {
            const directory = join(old.home, source, name)
            const references = join(directory, "references")
            if ((await readdir(references).catch(() => ["kept"])).length === 0)
              await rm(references, { recursive: true })
            if ((await readdir(directory)).length === 0) await rm(directory, { recursive: true })
          }
        }
        // The retired workflow skill is part of every earlier layout, the dev build's included.
        const workflow = join(source, "holyagent-workflow", "SKILL.md")
        const shipped = (
          await Bun.file(
            new URL("./fixtures/retired-codex-holyagent-workflow.md", import.meta.url),
          ).text()
        ).replaceAll("\r\n", "\n")
        await Bun.write(join(old.home, workflow), shipped)
        receipt.files[workflow] = Bun.CryptoHasher.hash("sha256", shipped, "hex")
        if (catalog === "three-skill") {
          const former = join(source, "hillclimb-iteration", "SKILL.md")
          const prior = (
            await Bun.file(new URL("./fixtures/retired-codex-hillclimb.md", import.meta.url)).text()
          ).replaceAll("\r\n", "\n")
          await Bun.write(join(old.home, former), prior)
          receipt.files[former] = Bun.CryptoHasher.hash("sha256", prior, "hex")
        }
        await Bun.write(receiptAt(old.home), JSON.stringify(receipt))
      }
      await Bun.write(join(old.home, "kept.txt"), "previous profile only\n")
      const prior = await files(old.home)
      const p = await profile(root, "current profile")
      const oldLink = marketSection(old.market).replace(
        "\nsource_type",
        " # preserve source-line comment\nsource_type",
      )
      const before = codexStartupConfig() + "\n" + extraSettings + "\n" + oldLink
      await Bun.write(p.config, before)
      const { fingerprint, lines } = await p.apply({ dryRun: true })
      expect(lines.some((line) => line.includes("relink the verified HolyAgent marketplace"))).toBe(
        true,
      )
      expect(await Bun.file(p.config).text()).toBe(before)
      expect(await Bun.file(receiptAt(p.home)).exists()).toBe(false)
      expect(p.shell.calls).toEqual([])
      expect(await p.apply({ expectedPlan: fingerprint })).toMatchObject({ ok: true })
      const after = await Bun.file(p.config).text()
      expect(after).toBe(
        before.replace(JSON.stringify(old.market), JSON.stringify(p.market)) +
          "\n" +
          pluginSection +
          hostTable,
      )
      expect(await files(old.home)).toEqual(prior)
      expect(await Bun.file(manifestAt(p.market)).exists()).toBe(true)
      expect(p.shell.calls.map(({ args }) => args)).toEqual([
        ...preflight,
        ["plugin", "add", CODEX_PLUGIN, "--json"],
        pluginList,
      ])
      const settled = await files(p.home)
      p.shell.calls.length = 0
      expect(await p.apply()).toMatchObject({ ok: true })
      expect(p.shell.calls.map(({ args }) => args)).toEqual(settledCalls)
      expect(await files(p.home)).toEqual(settled)
    } finally {
      await fixture.remove()
    }
  },
)

test.each(["local", "git"])(
  "a third-party %s same-name marketplace stays unchanged, with actionable guidance",
  async (kind) => {
    const fixture = await scratch("holyagent-codex-conflicting-market-")
    try {
      const root = await realpath(fixture.directory)
      const p = await profile(root, "profile")
      const external = join(root, "a local marketplace")
      const manifest = JSON.stringify({ name: CODEX_MARKETPLACE, plugins: [] })
      await Bun.write(manifestAt(external), manifest)
      const source = kind === "local" ? external : "https://example.invalid/another-marketplace"
      await Bun.write(
        p.config,
        codexStartupConfig() + "\n" + extraSettings + "\n" + marketSection(source, kind),
      )
      const original = await files(p.home)
      for (const dryRun of [true, false]) {
        await expect(p.apply({ dryRun })).rejects.toMatchObject({
          detail: expect.stringMatching(/kept it unchanged.*--codex-home/is),
        })
        expect(await files(p.home)).toEqual(original)
        expect(await Bun.file(manifestAt(external)).text()).toBe(manifest)
      }
      expect(p.shell.calls).toEqual([])
      expect(await Bun.file(receiptAt(p.home)).exists()).toBe(false)
    } finally {
      await fixture.remove()
    }
  },
)

test("an edit between marketplace review and Apply stops before native setup or file writes", async () => {
  const fixture = await scratch("holyagent-codex-market-review-stale-")
  try {
    const root = await realpath(fixture.directory)
    const p = await profile(root, "profile")
    await Bun.write(p.config, codexStartupConfig())
    const { fingerprint } = await p.apply({ dryRun: true })
    await Bun.write(p.config, codexStartupConfig() + "\n" + extraSettings)
    const before = await files(p.home)
    await expect(p.apply({ expectedPlan: fingerprint })).rejects.toMatchObject({
      detail: expect.stringContaining("changed after review"),
    })
    expect(p.shell.calls).toEqual([])
    expect(await files(p.home)).toEqual(before)
  } finally {
    await fixture.remove()
  }
})

test("a change during the native version probe stops before profile files or marketplace registration are written", async () => {
  const fixture = await scratch("holyagent-codex-market-apply-race-")
  try {
    const root = await realpath(fixture.directory)
    const home = join(root, "profile")
    const edited = codexStartupConfig() + "\n" + extraSettings
    const p = await profile(root, "profile", {
      onNativeVersion: () => writeFileSync(configAt(home), edited),
    })
    await Bun.write(p.config, codexStartupConfig())
    const { fingerprint } = await p.apply({ dryRun: true })
    await expect(p.apply({ expectedPlan: fingerprint })).rejects.toMatchObject({
      detail: expect.stringContaining("Profile changed during setup"),
    })
    expect(await files(p.home)).toEqual({ "config.toml": edited })
    expect(p.shell.lines()).toEqual(preflightLines)
  } finally {
    await fixture.remove()
  }
})

test.each(["missing receipt", "modified asset", "changed during apply"])(
  "a previous marketplace with %s cannot transfer ownership",
  async (condition) => {
    const fixture = await scratch("holyagent-codex-market-invalid-proof-")
    try {
      const root = await realpath(fixture.directory)
      const old = await profile(root, "previous profile")
      await old.apply()
      const oldAsset = join(old.market, "plugins", "holyagent", ".codex-plugin", "plugin.json")
      const p = await profile(root, "current profile", {
        onNativeVersion: () => {
          if (condition === "changed during apply") writeFileSync(oldAsset, "newer prior edit\n")
        },
      })
      await Bun.write(p.config, codexStartupConfig() + "\n" + marketSection(old.market))
      if (condition === "missing receipt") await rm(receiptAt(old.home))
      if (condition === "modified asset") await Bun.write(oldAsset, "prior edit\n")
      const before = await files(p.home)
      if (condition === "changed during apply") {
        const { fingerprint } = await p.apply({ dryRun: true })
        await expect(p.apply({ expectedPlan: fingerprint })).rejects.toMatchObject({
          detail: expect.stringContaining("kept it unchanged"),
        })
        expect(p.shell.lines()).toEqual(preflightLines)
        expect(await Bun.file(oldAsset).text()).toBe("newer prior edit\n")
      } else {
        await expect(p.apply({ dryRun: false })).rejects.toMatchObject({
          detail: expect.stringContaining("kept it unchanged"),
        })
        expect(p.shell.calls).toEqual([])
      }
      expect(await files(p.home)).toEqual(before)
    } finally {
      await fixture.remove()
    }
  },
)

test.each([false, true])(
  "a failed plugin install preserves prior source or defers to a concurrent config edit (edit: %j)",
  async (externalEdit) => {
    const fixture = await scratch("holyagent-codex-market-rollback-")
    try {
      const root = await realpath(fixture.directory)
      const old = await profile(root, "previous profile")
      await old.apply()
      const prior = await files(old.home)
      const config = configAt(join(root, "current profile"))
      const edit = "# independently updated while Codex was running\n"
      const p = await profile(root, "current profile", {
        failedInstall: () => {
          if (externalEdit) writeFileSync(config, readFileSync(config, "utf8") + edit)
        },
      })
      const before = codexStartupConfig() + "\n" + extraSettings + "\n" + marketSection(old.market)
      await Bun.write(p.config, before)
      const { fingerprint } = await p.apply({ dryRun: true })
      await expect(p.apply({ expectedPlan: fingerprint })).rejects.toMatchObject({
        detail: expect.stringContaining(
          externalEdit ? "Kept those changes" : "Restored the previous marketplace source",
        ),
      })
      const expected = externalEdit
        ? before.replace(JSON.stringify(old.market), JSON.stringify(p.market)) + edit
        : before
      expect(await Bun.file(p.config).text()).toBe(expected)
      expect(await files(old.home)).toEqual(prior)
    } finally {
      await fixture.remove()
    }
  },
)

const native = Bun.env.HOLYAGENT_TEST_CODEX

test.skipIf(native === undefined)(
  "native Codex registers, reopens and relinks an isolated local marketplace without network or login",
  async () => {
    if (native === undefined) throw new Error("Set HOLYAGENT_TEST_CODEX to the native Codex binary")
    const fixture = await scratch("holyagent-codex-market-native-")
    try {
      const directory = await realpath(fixture.directory)
      const env = {
        HOME: directory,
        USERPROFILE: directory,
        PATH: dirname(native),
        TERM: "dumb",
        HTTP_PROXY: "http://127.0.0.1:1",
        HTTPS_PROXY: "http://127.0.0.1:1",
        ALL_PROXY: "http://127.0.0.1:1",
      }
      const setup = (home: string, dryRun = false) =>
        Effect.runPromise(setupCodex(env, { home, dryRun }).pipe(Effect.provide(Shell.live(env))))
      const oldHome = join(directory, "previous profile")
      expect(await setup(oldHome)).toMatchObject({ ok: true })
      const created = await Bun.file(configAt(oldHome)).text()
      const registered = sourceFrom(created)
      expect(sameCodexMarketplacePath(registered, marketAt(oldHome))).toBe(true)
      if (process.platform === "win32") {
        const local = registered.replace(/^\\\\\?\\(?=[a-z]:\\)/i, "")
        expect(await realpath(local)).toBe(await realpath(marketAt(oldHome)))
      }
      expect(await setup(oldHome)).toMatchObject({ ok: true })
      expect(await Bun.file(configAt(oldHome)).text()).toBe(created)

      const nextHome = join(directory, "current profile")
      const before = codexStartupConfig() + "\n" + marketSection(registered, "local", true)
      await Bun.write(configAt(nextHome), before)
      expect((await setup(nextHome, true)).lines.join("\n")).toContain("relink the verified")
      expect(await Bun.file(configAt(nextHome)).text()).toBe(before)
      expect(await setup(nextHome)).toMatchObject({ ok: true })
      const migrated = await Bun.file(configAt(nextHome)).text()
      expect(sameCodexMarketplacePath(sourceFrom(migrated), marketAt(nextHome))).toBe(true)
      expect(await Bun.file(configAt(oldHome)).text()).toBe(created)
      expect(await setup(nextHome)).toMatchObject({ ok: true })
      expect(await Bun.file(configAt(nextHome)).text()).toBe(migrated)
    } finally {
      await fixture.remove()
    }
  },
  30_000,
)

test.each([
  "source before install",
  "managed tree before install",
  "source before list",
  "managed tree before list",
])(
  "live marketplace recheck rejects a change to the %s without a native plugin call",
  async (change) => {
    const fixture = await scratch("holyagent-codex-market-late-change-")
    try {
      const root = await realpath(fixture.directory)
      const home = join(root, "profile")
      const market = marketAt(home)
      const source = join(root, "different marketplace")
      const descriptor = join(market, "plugins", "holyagent", ".codex-plugin", "plugin.json")
      const fresh = change.endsWith("install")
      const changesTree = change.startsWith("managed tree")
      const activityPrefix = fresh ? "Installing " : "Checking enabled version "
      const alteredAsset = "an external edit to the managed plugin\n"
      let armed = fresh
      let changed = false
      const p = await profile(root, "profile", {
        onProgress: ({ label, activity }) => {
          if (!armed || label !== "Codex plugin" || activity?.startsWith(activityPrefix) !== true)
            return
          armed = false
          changed = true
          if (changesTree) {
            writeFileSync(descriptor, alteredAsset)
          } else {
            const config = readFileSync(configAt(home), "utf8")
            writeFileSync(
              configAt(home),
              config.replace(marketSection(market), marketSection(source)),
            )
          }
        },
      })
      let snapshot: Awaited<ReturnType<typeof files>> | undefined
      if (!fresh) {
        await p.apply()
        p.shell.calls.length = 0
        armed = true
        snapshot = await files(pluginCache(home))
      }
      await expect(p.apply()).rejects.toMatchObject({
        detail: expect.stringMatching(/changed|modified|marketplace/i),
      })
      expect(changed).toBe(true)
      expect(p.shell.calls.map(({ args }) => args)).toEqual(
        fresh ? [...preflight, ["plugin", "marketplace", "add", market, "--json"]] : preflight,
      )
      if (snapshot === undefined)
        await expect(readdir(pluginCache(home))).rejects.toMatchObject({ code: "ENOENT" })
      else expect(await files(pluginCache(home))).toEqual(snapshot)
      if (changesTree) expect(await Bun.file(descriptor).text()).toBe(alteredAsset)
      else expect(sourceFrom(await Bun.file(configAt(home)).text())).toBe(source)
    } finally {
      await fixture.remove()
    }
  },
)

const rootOnlyCatalog = Bun.env.HOLYAGENT_TEST_CODEX_ROOT_ONLY_CATALOG

const seedLegacyConfig = async (
  p: Awaited<ReturnType<typeof profile>>,
  afterFeatures = "",
  owned = true,
) => {
  await p.apply()
  const native = await Bun.file(p.config).text()
  const registration = native.startsWith(auditableCodexQuestionConfig)
    ? native.slice(auditableCodexQuestionConfig.length)
    : native
  const before = legacyDirectCodexStartupConfig + afterFeatures + registration
  await Bun.write(p.config, before)
  if (owned) {
    // Old receipts had no delegation provenance marker.
    const old = await Bun.file(receiptAt(p.home)).json()
    delete old.preserveDelegation
    await Bun.write(receiptAt(p.home), JSON.stringify(old))
  }
  p.shell.calls.length = 0
  return before
}

// Use the named Win32 security APIs to create and inspect a real protected ACL on the
// scratch config, independently of setup's handle/ReplaceFileW path and without a shell.
const configAcl = (file: string, protect: boolean) => {
  const p = FFIType.ptr
  const u = FFIType.u32
  const memory = dlopen("kernel32.dll", { LocalFree: { args: [p], returns: p } })
  try {
    const acl = dlopen("advapi32.dll", {
      GetNamedSecurityInfoW: { args: [p, u, u, p, p, p, p, p], returns: u },
      SetNamedSecurityInfoW: { args: [p, u, u, p, p, p, p], returns: u },
      ConvertSecurityDescriptorToStringSecurityDescriptorW: {
        args: [p, u, u, p, p],
        returns: FFIType.i32,
      },
    })
    try {
      const name = Buffer.from(file + "\0", "utf16le")
      const fileObject = 1
      const ownerAndDacl = 0x0000_0005
      const protectedDacl = 0x8000_0004
      // These cells contain only pointers written by the documented Win32 out parameters.
      const outputPointer = (cell: BigUint64Array) => read.ptr(ptr(cell)) as Pointer | null
      const withDescriptor = <T>(use: (descriptor: Pointer, dacl: Pointer | null) => T) => {
        const descriptorOut = new BigUint64Array(1)
        const daclOut = new BigUint64Array(1)
        expect(
          acl.symbols.GetNamedSecurityInfoW(
            ptr(name),
            fileObject,
            ownerAndDacl,
            null,
            null,
            ptr(daclOut),
            null,
            ptr(descriptorOut),
          ),
          "read fixture security descriptor",
        ).toBe(0)
        const descriptor = outputPointer(descriptorOut)
        if (!descriptor) throw new Error("missing fixture security descriptor")
        try {
          return use(descriptor, outputPointer(daclOut))
        } finally {
          memory.symbols.LocalFree(descriptor)
        }
      }
      if (protect) {
        withDescriptor((_descriptor, dacl) => {
          if (!dacl) throw new Error("fixture has no DACL to protect")
          expect(
            acl.symbols.SetNamedSecurityInfoW(
              ptr(name),
              fileObject,
              protectedDacl,
              null,
              null,
              dacl,
              null,
            ),
            "protect fixture DACL without changing the owner",
          ).toBe(0)
        })
      }
      return withDescriptor((descriptor) => {
        const sddlOut = new BigUint64Array(1)
        const length = new Uint32Array(1)
        expect(
          acl.symbols.ConvertSecurityDescriptorToStringSecurityDescriptorW(
            descriptor,
            1,
            ownerAndDacl,
            ptr(sddlOut),
            ptr(length),
          ),
          "read the fixture owner and DACL",
        ).not.toBe(0)
        const sddl = outputPointer(sddlOut)
        if (!sddl) throw new Error("missing fixture owner and DACL text")
        try {
          const characters = length[0] ?? 0
          if (characters < 2 || characters > 64 * 1024)
            throw new Error("unexpected fixture DACL length")
          const snapshot = Buffer.from(toArrayBuffer(sddl, 0, 2 * characters))
            .toString("utf16le")
            .replace(/\0$/, "")
          expect(snapshot).toMatch(/^O:[^:]+D:P/)
          return snapshot
        } finally {
          memory.symbols.LocalFree(sddl)
        }
      })
    } finally {
      acl.close()
    }
  } finally {
    memory.close()
  }
}

test("only the positively owned profile migrates after a minimum Codex 0.172.0 check", async () => {
  const fixture = await scratch("holyagent-codex-legacy-delegation-")
  try {
    const root = await realpath(fixture.directory)
    const p = await profile(root, "selected profile")
    const unrelated = await profile(root, "unselected profile")
    const otherBefore = await seedLegacyConfig(unrelated)
    const before = await seedLegacyConfig(p, ["\n[windows]", 'sandbox = "elevated"', ""].join("\n"))
    const permissions =
      process.platform === "win32" ? configAcl(p.config, true) : (await lstat(p.config)).mode
    const syntheticAuth = join(p.home, "auth.json")
    await Bun.write(syntheticAuth, '{"synthetic":"unchanged"}\n')
    const preview = await p.apply({ dryRun: true, force: true })
    expect(preview.lines.join("\n")).toContain("after verifying Codex 0.172.0 or newer")
    expect(await Bun.file(p.config).text()).toBe(before)
    expect(p.shell.calls).toEqual([])
    const result = await p.apply({ expectedPlan: preview.fingerprint, force: true })
    expect(result.lines.join("\n")).toContain("removed the two legacy HolyAgent disable settings")
    expect(result.lines.join("\n")).toContain("Live delegation was not verified.")
    expect(await Bun.file(p.config).text()).toBe(
      before.replace("enabled = false\n", "").replace("multi_agent_v2 = false\n", ""),
    )
    expect(
      process.platform === "win32" ? configAcl(p.config, false) : (await lstat(p.config)).mode,
    ).toBe(permissions)
    expect(await Bun.file(unrelated.config).text()).toBe(otherBefore)
    expect(await Bun.file(syntheticAuth).text()).toBe('{"synthetic":"unchanged"}\n')
    expect((await p.apply()).lines.join("\n")).not.toContain("removed the two legacy")
    expect((await Bun.file(receiptAt(p.home)).json()).preserveDelegation).toBe(true)
  } finally {
    await fixture.remove()
  }
}, 15_000)

test.each([
  { version: "0.180.1", migrates: true },
  { version: "0.171.9", migrates: false },
  { version: "0.172.0-alpha.2", migrates: false },
])(
  "config repair on Codex $version follows the 0.172.0 minimum",
  async ({ version, migrates }) => {
    const fixture = await scratch("holyagent-codex-minimum-delegation-")
    try {
      const p = await profile(await realpath(fixture.directory), "minimum " + version, { version })
      const before = await seedLegacyConfig(p)
      const preview = await p.apply({ dryRun: true, force: true })
      const applied = p.apply({ expectedPlan: preview.fingerprint, force: true })
      if (migrates) {
        expect((await applied).lines.join("\n")).toContain("removed the two legacy")
        expect(await Bun.file(p.config).text()).toBe(
          before.replace("enabled = false\n", "").replace("multi_agent_v2 = false\n", ""),
        )
      } else {
        await expect(applied).rejects.toMatchObject({
          detail: expect.stringContaining("needs stable Codex 0.172.0 or newer"),
        })
        expect(await Bun.file(p.config).text()).toBe(before)
      }
    } finally {
      await fixture.remove()
    }
  },
  15_000,
)

test.each([
  { name: "new receipt", version: "0.172.0", owned: false, extra: "" },
  { name: "different CLI", version: "0.180.1", owned: true, extra: "" },
  { name: "modern explicit off", version: "0.172.0", owned: true, extra: "multi_agent = false\n" },
  { name: "legacy alias off", version: "0.172.0", owned: true, extra: "collab = false\n" },
])("keeps the original delegation config for $name", async ({ name, version, owned, extra }) => {
  const fixture = await scratch("holyagent-codex-kept-delegation-")
  try {
    const p = await profile(await realpath(fixture.directory), name, { version })
    const before = await seedLegacyConfig(p, extra, owned)
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await p.apply()
      expect(result.lines.join("\n")).toContain("Codex delegation: kept")
      expect(await Bun.file(p.config).text()).toBe(before)
    }
  } finally {
    await fixture.remove()
  }
})

test("does not migrate a busy profile and retries only after the existing lock is removed", async () => {
  const fixture = await scratch("holyagent-codex-busy-delegation-")
  try {
    const p = await profile(await realpath(fixture.directory), "busy")
    const before = await seedLegacyConfig(p)
    const lock = join(p.home, "holyagent", ".delegation-migration.lock")
    await Bun.write(lock, "existing lock\n")
    const receipt = await Bun.file(receiptAt(p.home)).text()
    await expect(p.apply({ force: true })).rejects.toMatchObject({
      detail: expect.stringContaining("Could not lock this Codex profile"),
    })
    expect(await Bun.file(receiptAt(p.home)).text()).toBe(receipt)
    expect(await Bun.file(p.config).text()).toBe(before)
    expect(await Bun.file(lock).text()).toBe("existing lock\n")
    await rm(lock)
    expect((await p.apply({ force: true })).lines.join("\n")).toContain("removed the two legacy")
  } finally {
    await fixture.remove()
  }
})

test.skipIf(process.platform === "win32")(
  "does not migrate a non-private POSIX config or change its permissions",
  async () => {
    const fixture = await scratch("holyagent-codex-shared-delegation-")
    try {
      const p = await profile(await realpath(fixture.directory), "non-private")
      const before = await seedLegacyConfig(p)
      await chmod(p.config, 0o640)
      await expect(p.apply({ force: true })).rejects.toMatchObject({
        detail: expect.stringContaining("Could not verify private permissions"),
      })
      expect(await Bun.file(p.config).text()).toBe(before)
      expect((await lstat(p.config)).mode & 0o777).toBe(0o640)
    } finally {
      await fixture.remove()
    }
  },
)

test("initial setup does not adopt an unowned legacy-looking off policy as its own", async () => {
  const fixture = await scratch("holyagent-codex-unowned-legacy-")
  try {
    const p = await profile(await realpath(fixture.directory), "existing explicit opt-out")
    await Bun.write(p.config, legacyDirectCodexStartupConfig)
    expect((await p.apply()).lines.join("\n")).toContain("kept existing restrictions")
    const saved = await Bun.file(p.config).text()
    expect(saved.startsWith(legacyDirectCodexStartupConfig)).toBe(true)
    expect((await p.apply()).lines.join("\n")).toContain("kept existing restrictions")
    expect(await Bun.file(p.config).text()).toBe(saved)
  } finally {
    await fixture.remove()
  }
})

test.skipIf(rootOnlyCatalog === undefined)(
  "explicit root-only mode accepts the audited minimum and newer stable releases, but rejects older and prerelease builds",
  async () => {
    if (rootOnlyCatalog === undefined) throw new Error("Expected the Codex 0.172.0 catalog fixture")
    const fixture = await scratch("holyagent-codex-root-only-capability-")
    try {
      const root = await realpath(fixture.directory)
      for (const version of ["0.172.0", "0.180.1"]) {
        const approved = await profile(root, `verified runtime ${version}`, { version })
        expect(await approved.apply({ catalog: rootOnlyCatalog })).toMatchObject({ ok: true })
        expect(Bun.TOML.parse(await Bun.file(approved.config).text())).toMatchObject({
          agents: { enabled: true, max_depth: 1 },
        })
      }
      for (const version of ["0.171.9", "0.172.0-alpha.2"]) {
        const older = await profile(root, `unverified runtime ${version}`, { version })
        const { fingerprint } = await older.apply({ catalog: rootOnlyCatalog, dryRun: true })
        expect(older.shell.calls).toEqual([])
        await expect(
          older.apply({ catalog: rootOnlyCatalog, expectedPlan: fingerprint }),
        ).rejects.toMatchObject({
          detail: expect.stringMatching(/root.only.*0\.172\.0 or newer/i),
        })
        await expect(readdir(older.home)).rejects.toMatchObject({ code: "ENOENT" })
        for (const call of older.shell.calls) expect(preflightLines).toContain(call.line)
      }
    } finally {
      await fixture.remove()
    }
  },
)
