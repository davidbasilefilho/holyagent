import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import {
  BROWSE_MCP_SERVER,
  BROWSE_TOOLS,
  BROWSER_SERVER_COMMAND,
  BROWSER_USE_ALL_TOOLS,
  BROWSER_USE_MCP_SERVER,
  BROWSER_USE_PACKAGE,
  BROWSER_USE_TOOLS,
  CAPABILITIES,
  type CapabilityDefinition,
  capabilityPackages,
  COMPUTER_USE_TOOLS,
  enabledCapabilities,
  FEATURE_DEFAULTS,
  FEATURE_PACKAGES,
  formContent,
  formNeeds,
  managedCapabilityPackages,
  NPM_REGISTRY,
  npxServerArgs,
  PYPI_INDEX,
  screenTools,
  serversWithheld,
  T3_PREVIEW_TOOLS,
  T3_VISUAL_TOOLS,
  unavailableIn,
  uvxServerArgs,
} from "@holyagent/core/config/capabilities.ts"
import { piPackages } from "@holyagent/core/config/packages.ts"
import {
  PI_PACKAGE_VERSIONS,
  piPackageSource,
  piPackageSpecifier,
} from "@holyagent/core/config/pi-packages.ts"
import { PYPI_PACKAGE_VERSIONS } from "@holyagent/core/config/pypi-packages.ts"
import { Config, ConfigFile } from "@holyagent/core/config/schema.ts"
import { toolSettings } from "@holyagent/core/pi/tools.ts"
import { Effect, Schema } from "effect"

import pypiPins from "../../../core/src/config/pypi-packages.json" with { type: "json" }
import { DEFAULT_CONFIG } from "./defaults.ts"

const withFeatures = (features: Record<string, unknown>) => ({
  ...DEFAULT_CONFIG,
  pi: { ...DEFAULT_CONFIG.pi, features: { ...DEFAULT_CONFIG.pi.features, ...features } },
})

/**
 * A capability a later change would add as one entry: a package on a headless machine, another
 * otherwise.
 */
const SYNTHETIC: CapabilityDefinition = {
  name: "screen-shot",
  feature: "screenShot",
  description: "A made-up capability for the tests",
  skills: ["shot"],
  applicability: "both",
  defaultOn: false,
  needs: [],
  forms: {
    headless: { packages: ["pi-web-kit"], mcpServers: [] },
    normal: { packages: ["billion-context", "pi-web-kit"], mcpServers: [] },
  },
  tools: { rootExclude: [], visual: [], screen: [] },
  settings: [],
  health: ["packages"],
}

describe("the capability registry", () => {
  test("does not offer the POSIX-only process package on native Windows", () => {
    const capability = CAPABILITIES.find(
      (entry) => entry.feature === "processes",
    ) as CapabilityDefinition
    expect(unavailableIn(capability, "normal", "win32-x64")).toContain("does not support win32")
    expect(unavailableIn(capability, "headless", "linux-x64")).toBeUndefined()
    expect(
      capabilityPackages(DEFAULT_CONFIG.pi.features, "normal", CAPABILITIES, "win32-x64"),
    ).not.toContain("@aliou/pi-processes")
    expect(
      capabilityPackages(DEFAULT_CONFIG.pi.features, "normal", CAPABILITIES, "linux-x64"),
    ).toContain("@aliou/pi-processes")
  })

  test("every entry is one switch of pi.features with the registry's default, and no other switch exists", async () => {
    const decoded = await Effect.runPromise(Schema.decodeUnknownEffect(Config)({}))
    const features = decoded.pi.features as Record<string, unknown>
    expect(Object.keys(features).toSorted()).toEqual(
      ["web", ...CAPABILITIES.map((capability) => capability.feature)].toSorted(),
    )
    for (const capability of CAPABILITIES)
      expect(features[capability.feature]).toBe(capability.defaultOn)
    expect(Object.entries(FEATURE_DEFAULTS)).toEqual(
      CAPABILITIES.map((capability) => [capability.feature, capability.defaultOn]),
    )
  })

  test("names and features are unique, and a name is a kebab-case flag", () => {
    expect(new Set(CAPABILITIES.map((capability) => capability.name)).size).toBe(
      CAPABILITIES.length,
    )
    expect(new Set(CAPABILITIES.map((capability) => capability.feature)).size).toBe(
      CAPABILITIES.length,
    )
    for (const capability of CAPABILITIES) expect(capability.name).toMatch(/^[a-z]+(-[a-z]+)*$/)
  })

  test("every package an entry names has a minimum version in pi-packages.json, and the registry holds no version", async () => {
    for (const capability of CAPABILITIES)
      for (const form of ["headless", "normal"] as const)
        for (const name of capabilityPackages({ [capability.feature]: true }, form))
          expect(PI_PACKAGE_VERSIONS[name]).toMatch(
            /^\^(?:[1-9]\d*\.0\.0|0\.[1-9]\d*\.0|0\.0\.\d+)$/,
          )
    const source = await Bun.file(
      join(import.meta.dir, "..", "..", "..", "core", "src", "config", "capabilities.ts"),
    ).text()
    expect(source).not.toMatch(/\d+\.\d+\.\d+/)
  })

  test("0.3.0 config files still decode and mean the same: every feature key of that release, strictly", async () => {
    const written = {
      pi: {
        features: {
          web: false,
          processes: false,
          todo: true,
          ask: false,
          mcp: false,
          computerUse: false,
          contextCompression: true,
          subagents: false,
        },
      },
    } as const
    const file = await Effect.runPromise(
      Schema.decodeUnknownEffect(ConfigFile, { onExcessProperty: "error" })(written),
    )
    expect(file).toEqual(written)
    const config = await Effect.runPromise(Schema.decodeUnknownEffect(Config)(written))
    // Only the keys a later release added (the Codex provider's Luna Reserve, context_management and auto-review,
    // the just-bash shell, fff, browser use and the MiniMax and Z.ai MCP servers) take their default.
    expect(config.pi.features).toEqual({
      ...written.pi.features,
      lunaReserve: true,
      contextManagement: true,
      autoReview: false,
      justBash: true,
      fff: true,
      browserUse: true,
      minimaxMcp: true,
      zaiMcp: true,
    })
    const unknown = Schema.decodeUnknownEffect(ConfigFile, { onExcessProperty: "error" })({
      pi: { features: { notACapability: true } },
    })
    await expect(Effect.runPromise(unknown)).rejects.toThrow()
  })

  test("the default packages preserve registry order and omit unavailable platform packages", () => {
    expect(piPackages(DEFAULT_CONFIG)).toEqual([
      piPackageSource("pi-provider-kimi-code"),
      ...(["subagents", "contextCompression", "todo", "ask", "processes", "fff"] as const)
        .filter((feature) => feature !== "processes" || process.platform !== "win32")
        .map((feature) => piPackageSource(FEATURE_PACKAGES[feature])),
    ])
  })
})

describe("registry-driven selection", () => {
  test("enabledCapabilities keeps the registry order and drops what is off or not offered in the form", () => {
    const names = (features: Record<string, unknown>, form?: "headless" | "normal") =>
      enabledCapabilities(features, form === undefined ? {} : { form }).map(
        (capability) => capability.name,
      )
    const all = Object.fromEntries(CAPABILITIES.map((capability) => [capability.feature, true]))
    expect(names(all)).toEqual(CAPABILITIES.map((capability) => capability.name))
    expect(names({ ...all, todo: false })).not.toContain("todo")
    expect(names(all, "headless")).not.toContain("computer-use")
    expect(names(all, "normal")).toContain("computer-use")
    expect(names({})).toEqual([])
  })

  test("a form that differs in packages selects its own, and a form the entry does not offer selects none", () => {
    const features = { screenShot: true, todo: true }
    const definitions = [...CAPABILITIES, SYNTHETIC]
    expect(capabilityPackages(features, "normal", definitions)).toEqual([
      "@juicesharp/rpiv-todo",
      "billion-context",
      "pi-web-kit",
    ])
    expect(capabilityPackages(features, "headless", definitions)).toEqual([
      "@juicesharp/rpiv-todo",
      "pi-web-kit",
    ])
    expect(capabilityPackages({ screenShot: false }, "normal", definitions)).toEqual([])
    expect(unavailableIn(SYNTHETIC, "headless")).toBeUndefined()
    expect(capabilityPackages({ computerUse: true }, "headless")).toEqual([])
    expect(capabilityPackages({ computerUse: true }, "normal")).toEqual([])
  })

  test("piPackages applies the form: the headless form leaves out computer use, and an added entry is one more package", () => {
    const headless = piPackages(DEFAULT_CONFIG, undefined, "headless")
    expect(headless).toEqual(
      piPackages(DEFAULT_CONFIG).filter((source) => !source.includes("pi-computer-use")),
    )
    const added = piPackages(withFeatures({ screenShot: true }), undefined, "headless", [
      ...CAPABILITIES,
      SYNTHETIC,
    ])
    expect(added.at(-1)).toBe(piPackageSource("pi-web-kit"))
    expect(added).toHaveLength(headless.length + 1)
  })

  test("the managed packages cover every form, so setup can remove a package its form no longer loads", () => {
    expect(managedCapabilityPackages([...CAPABILITIES, SYNTHETIC])).toEqual([
      "@tintinweb/pi-subagents",
      "billion-context",
      "@juicesharp/rpiv-todo",
      "@juicesharp/rpiv-ask-user-question",
      "@aliou/pi-processes",
      "@ff-labs/pi-fff",
      "pi-web-kit",
    ])
    expect(managedCapabilityPackages().some((name) => name.includes("pi-computer-use"))).toBe(false)
  })
})

describe("the fff capability", () => {
  const fff = CAPABILITIES.find((capability) => capability.name === "fff")
  const source = piPackageSource("@ff-labs/pi-fff")

  test("loads @ff-labs/pi-fff at its range in both forms, behind the pi.features.fff switch, on by default", () => {
    expect(source).toBe(`npm:@ff-labs/pi-fff@${piPackageSpecifier("@ff-labs/pi-fff")}`)
    expect(source).not.toContain("^")
    expect(fff?.feature).toBe("fff")
    expect(fff?.defaultOn).toBe(true)
    expect(piPackages(DEFAULT_CONFIG, undefined, "normal")).toContain(source)
    expect(piPackages(DEFAULT_CONFIG, undefined, "headless")).toContain(source)
    expect(piPackages(withFeatures({ fff: false }))).not.toContain(source)
  })

  test("is offered on every platform its native library covers: macOS, Linux and Windows on x64 and arm64", () => {
    for (const host of [
      "darwin-x64",
      "darwin-arm64",
      "linux-x64",
      "linux-arm64",
      "win32-x64",
      "win32-arm64",
    ])
      for (const form of ["headless", "normal"] as const) {
        expect(fff && unavailableIn(fff, form, host)).toBeUndefined()
        expect(piPackages(DEFAULT_CONFIG, undefined, form, CAPABILITIES, host)).toContain(source)
      }
  })

  test("is unavailable where the native library has no build, and then loads no package and writes no setting", () => {
    for (const host of ["freebsd-x64", "linux-ia32", "linux-riscv64", "win32-ia32", "sunos-x64"]) {
      expect(fff && unavailableIn(fff, "normal", host)).toContain(host)
      expect(capabilityPackages({ fff: true }, "normal", CAPABILITIES, host)).toEqual([])
      expect(piPackages(DEFAULT_CONFIG, undefined, "normal", CAPABILITIES, host)).not.toContain(
        source,
      )
      expect(
        enabledCapabilities({ fff: true }, { form: "normal", platform: host }).map(
          (capability) => capability.name,
        ),
      ).toEqual([])
      expect(
        toolSettings(DEFAULT_CONFIG, undefined, "normal", host).filter((patch) =>
          patch.file.endsWith("pi-fff.json"),
        ),
      ).toEqual([])
    }
    // Setup still manages the package everywhere, so it can remove one a host no longer offers.
    expect(managedCapabilityPackages()).toContain("@ff-labs/pi-fff")
  })

  test("another capability is not held back by the host", () => {
    expect(
      capabilityPackages({ todo: true, fff: true }, "normal", CAPABILITIES, "freebsd-x64"),
    ).toEqual(["@juicesharp/rpiv-todo"])
  })
})

describe("registry-driven tool settings", () => {
  const files = (config: Parameters<typeof toolSettings>[0], form?: "headless" | "normal") =>
    toolSettings(config, undefined, form).map((patch) => patch.file)

  test("each enabled capability contributes its settings, in registry order", () => {
    const settingsOf = (capability: CapabilityDefinition) => capability.settings
    const all = CAPABILITIES.flatMap(settingsOf)
    expect(toolSettings(DEFAULT_CONFIG).slice(-all.length)).toEqual(all)
  })

  test("a patch that names `whileOn` is written only while that capability is on", () => {
    const features = new Set<string>(CAPABILITIES.map((capability) => capability.feature))
    const patches = (CAPABILITIES as ReadonlyArray<CapabilityDefinition>).flatMap(
      (capability) => capability.settings,
    )
    const dependent = patches.filter((patch) => patch.whileOn !== undefined)
    expect(dependent.length).toBeGreaterThan(0)
    for (const patch of dependent) {
      expect(features.has(patch.whileOn ?? "")).toBe(true)
      expect(toolSettings(DEFAULT_CONFIG)).toContainEqual(patch)
    }
    const off = toolSettings(withFeatures({ contextCompression: false }))
    for (const patch of dependent.filter((entry) => entry.whileOn === "contextCompression"))
      expect(off).not.toContainEqual(patch)
  })

  test("a capability that is off or not offered in the form writes no settings", () => {
    expect(
      CAPABILITIES.find((capability) => capability.feature === "computerUse")?.settings,
    ).toEqual([])
    expect(files(withFeatures({ subagents: false }))).not.toContain("~/.pi/agent/subagents.json")
    expect(files(DEFAULT_CONFIG, "headless")).toContain("~/.pi/agent/subagents.json")
  })
})

describe("the browser-use capability entry", () => {
  const entry = CAPABILITIES.find((capability) => capability.name === "browser-use")
  if (entry === undefined) throw new Error("the registry has no browser-use capability")

  test("is on by default for the specialists, with browse in the normal form and browser-use in the headless one", () => {
    expect(entry).toMatchObject({
      feature: "browserUse",
      defaultOn: true,
      applicability: "specialists",
      skills: [],
      settings: [],
    })
    const needsOf = (form: "headless" | "normal") =>
      (formContent(entry, form)?.needs ?? []).map((need) =>
        need.kind === "node" ? need.minimum : need.kind,
      )
    expect(entry.forms.normal).toMatchObject({
      packages: [],
      mcpServers: [BROWSE_MCP_SERVER],
      pairing: true,
    })
    expect(needsOf("normal")).toEqual(["command", "display", [22, 19, 0]])
    expect(entry.forms.headless).toMatchObject({
      packages: [],
      mcpServers: [BROWSER_USE_MCP_SERVER],
    })
    expect(needsOf("headless")).toEqual(["command", "chromium"])
    expect(entry.forms.headless).not.toHaveProperty("pairing")
    expect(DEFAULT_CONFIG.pi.features.browserUse).toBe(true)
  })

  test("the headless server is browser-use at its PyPI range, run by uvx with no uv config and the public index", () => {
    expect(PYPI_PACKAGE_VERSIONS[BROWSER_USE_PACKAGE]).toBe(pypiPins["browser-use"])
    expect(PYPI_INDEX).toBe("https://pypi.org/simple")
    expect(BROWSER_USE_MCP_SERVER).toEqual({
      name: "browser_use",
      command: "uvx",
      args: [
        "--no-config",
        "--default-index",
        "https://pypi.org/simple",
        "--from",
        `browser-use${pypiPins["browser-use"]}`,
        "browser-use",
        "--cli-mcp",
      ],
      launchesChromium: true,
    })
    // One argument with both bounds, and no `==` that would pin a release.
    expect(pypiPins["browser-use"]).toMatch(/^>=\d+\.\d+\.\d+,<\d+\.\d+\.\d+$/)
    expect(BROWSER_SERVER_COMMAND).toBe("browser-server")
  })

  test("uvxServerArgs puts every uv option before the package, so uvx reads them as its own", () => {
    const args = uvxServerArgs("browser-use", ["browser-use", "--cli-mcp", "--extra"])
    expect(args.indexOf("--no-config")).toBe(0)
    expect(
      args.slice(args.indexOf("--default-index"), args.indexOf("--default-index") + 2),
    ).toEqual(["--default-index", PYPI_INDEX])
    expect(args.slice(args.indexOf("--from"))).toEqual([
      "--from",
      `browser-use${PYPI_PACKAGE_VERSIONS["browser-use"]}`,
      "browser-use",
      "--cli-mcp",
      "--extra",
    ])
  })

  test("every npx launch of a screen MCP server passes the public registry, for the scope and for the rest", () => {
    const servers = CAPABILITIES.flatMap((capability) =>
      (["headless", "normal"] as const).flatMap(
        (form) => formContent(capability, form)?.mcpServers ?? [],
      ),
    )
    expect(servers.map(({ name }) => name).toSorted()).toEqual([
      "browse",
      "browser_use",
      "holyagent_cua_driver",
    ])
    for (const server of servers.filter(({ command }) => command === "npx")) {
      // Before the package, so npx reads them as its own options and not the package's.
      const package_ = server.args.findIndex((argument) => /^@[^/]+\/[^@]+@/.test(argument))
      expect(server.args.slice(0, package_)).toContain(`--registry=${NPM_REGISTRY}`)
      const scope = /^(@[^/]+)\//.exec(server.args[package_] ?? "")?.[1]
      expect(server.args.slice(0, package_)).toContain(`--${scope}:registry=${NPM_REGISTRY}`)
    }
    expect(NPM_REGISTRY).toBe("https://registry.npmjs.org/")
    // The arguments of a package that is not scoped get only the plain one.
    expect(npxServerArgs("pi-web-kit", ["x"])).toEqual([
      "--registry=https://registry.npmjs.org/",
      "-y",
      `pi-web-kit@${piPackageSpecifier("pi-web-kit")}`,
      "x",
    ])
    // A caret is not safe in a command line a `.cmd` launcher reads, so the range is written as
    // the prefix npx reads as the same interval.
    expect(npxServerArgs("pi-web-kit", [])).not.toContainEqual(expect.stringContaining("^"))
  })

  test("needs npx, a graphical session and Node.js in the normal form, and uvx and a Chromium in the headless one", () => {
    const named = (form: "headless" | "normal") =>
      formNeeds(entry, form).map((need) => (need.kind === "command" ? need.command : need.kind))
    expect(entry.needs).toEqual([])
    expect(named("normal")).toEqual(["npx", "display", "node"])
    expect(named("headless")).toEqual(["uvx", "chromium"])
    expect(entry.health).toEqual(["needs"])
  })

  test("grants the server's tools of the form to a screen Assignment, never both, and keeps them from the root", () => {
    expect(entry.tools).toEqual({
      rootExclude: [...BROWSE_TOOLS, ...BROWSER_USE_ALL_TOOLS],
      visual: [],
      screen: [...BROWSE_TOOLS, ...BROWSER_USE_TOOLS],
    })
    expect(screenTools(entry, "normal")).toEqual(BROWSE_TOOLS)
    expect(screenTools(entry, "headless")).toEqual(BROWSER_USE_TOOLS)
    // Specialists get the two tools by name: browser_login, which opens a browser for a person to
    // approve, is not granted, and the root is kept from every tool of the server.
    expect(BROWSER_USE_TOOLS).toEqual([
      "mcp__browser_use__browser_exec",
      "mcp__browser_use__browser_screenshot",
    ])
    expect(BROWSER_USE_TOOLS).not.toContain("mcp__browser_use__browser_login")
    expect(BROWSER_USE_ALL_TOOLS).toEqual(["mcp__browser_use__*"])
    // The capabilities that have no server keep their screen tools whatever the form.
    const computerUse = CAPABILITIES.find(({ name }) => name === "computer-use")
    const mcp = CAPABILITIES.find(({ name }) => name === "mcp")
    expect(computerUse?.tools.visual).toEqual(COMPUTER_USE_TOOLS)
    expect(computerUse && screenTools(computerUse, "normal")).toEqual([])
    expect(computerUse && screenTools(computerUse, "headless")).toEqual([])
    for (const form of ["headless", "normal"] as const)
      expect(mcp && screenTools(mcp, form)).toEqual(T3_PREVIEW_TOOLS)
  })

  test("its servers are withheld, with the reason, only while the MCP extension is off", () => {
    for (const form of ["headless", "normal"] as const) {
      expect(serversWithheld(entry, form, { mcp: true })).toBeUndefined()
      expect(serversWithheld(entry, form, { mcp: false })).toContain("pi.features.mcp is false")
    }
    // A capability that adds no server has nothing withheld.
    const todo = CAPABILITIES.find(({ name }) => name === "todo")
    expect(todo && serversWithheld(todo, "normal", { mcp: false })).toBeUndefined()
  })

  test("loads no Pi package in either form: the servers run through npx and uvx at their pins", () => {
    for (const form of ["headless", "normal"] as const)
      expect(capabilityPackages({ browserUse: true }, form)).toEqual([])
    expect(managedCapabilityPackages()).not.toContain("@opencode/browse")
    expect(managedCapabilityPackages()).not.toContain("browser-use")
  })

  test("only browser use and T3's preview tools are granted by the screen capability", () => {
    expect(
      CAPABILITIES.filter((capability) => capability.tools.screen.length > 0).map(
        (capability) => capability.name,
      ),
    ).toEqual(["mcp", "browser-use"])
    expect(CAPABILITIES.flatMap((capability) => capability.tools.screen).toSorted()).toEqual(
      [...T3_PREVIEW_TOOLS, ...BROWSE_TOOLS, ...BROWSER_USE_TOOLS].toSorted(),
    )
    for (const tool of T3_PREVIEW_TOOLS) expect(T3_VISUAL_TOOLS).toContain(tool)
  })
})
