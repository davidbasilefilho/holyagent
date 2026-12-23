import { describe, expect, test } from "bun:test"

import {
  BROWSE_PACKAGE,
  FEATURE_PACKAGES,
  ZAI_VISION_PACKAGE,
} from "@holyagent/core/config/capabilities.ts"
import { piPackages, WEB_KIT_PACKAGE } from "@holyagent/core/config/packages.ts"
import {
  PI_PACKAGE_VERSIONS,
  type PiPackageName,
  piPackageSource,
} from "@holyagent/core/config/pi-packages.ts"
import { PYPI_PACKAGE_VERSIONS } from "@holyagent/core/config/pypi-packages.ts"
import type { Config } from "@holyagent/core/config/schema.ts"

import piPins from "../../../core/src/config/pi-packages.json" with { type: "json" }
import pypiPins from "../../../core/src/config/pypi-packages.json" with { type: "json" }
import { commandSpecifier } from "../../../core/src/config/version-range.ts"
import { DEFAULT_CONFIG } from "./defaults.ts"

const withFeatures = (features: Partial<Config["pi"]["features"]>): Config => ({
  ...DEFAULT_CONFIG,
  pi: { ...DEFAULT_CONFIG.pi, features: { ...DEFAULT_CONFIG.pi.features, ...features } },
})

const ALL_NAMES: ReadonlyArray<PiPackageName> = [
  "pi-provider-kimi-code",
  ...Object.values(FEATURE_PACKAGES),
  WEB_KIT_PACKAGE,
]

/** The source of a package at its range, written the shell-safe way (`0.6`, not `^0.6.0`). */
const pinned = (name: keyof typeof PI_PACKAGE_VERSIONS) =>
  `npm:${name}@${commandSpecifier(piPins[name])}`

// Exercise the complete package list on a supported platform regardless of the test host.
const packagesOnLinux = (config: Config) =>
  piPackages(config, undefined, "normal", undefined, "linux-x64")

describe("piPackages", () => {
  test("the default config loads the provider and every feature's package, each at its range", () => {
    expect(packagesOnLinux(DEFAULT_CONFIG)).toEqual([
      pinned("pi-provider-kimi-code"),
      pinned("@tintinweb/pi-subagents"),
      pinned("billion-context"),
      pinned("@juicesharp/rpiv-todo"),
      pinned("@juicesharp/rpiv-ask-user-question"),
      pinned("@aliou/pi-processes"),
      pinned("@ff-labs/pi-fff"),
    ])
    // A source names the line as a prefix, never an exact release or a caret: `pi install` runs
    // through `cmd.exe` on Windows, which reads a caret as syntax.
    for (const source of packagesOnLinux(DEFAULT_CONFIG))
      expect(source).toMatch(/^npm:(?:@[^/@]+\/)?[^/@]+@\d+(?:\.\d+){0,2}$/)
  })

  test.each([
    ["processes", "@aliou/pi-processes"],
    ["todo", "@juicesharp/rpiv-todo"],
    ["ask", "@juicesharp/rpiv-ask-user-question"],
    ["fff", "@ff-labs/pi-fff"],
    ["contextCompression", "billion-context"],
    ["subagents", "@tintinweb/pi-subagents"],
  ] as const)("disabling %s drops %s and nothing else", (feature, name) => {
    const all = packagesOnLinux(DEFAULT_CONFIG)
    const without = packagesOnLinux(withFeatures({ [feature]: false }))
    expect(without).toEqual(all.filter((entry) => entry !== pinned(name)))
    expect(without).toHaveLength(all.length - 1)
  })

  test("Windows omits processes while Linux loads it", () => {
    expect(piPackages(DEFAULT_CONFIG, undefined, "normal", undefined, "win32-x64")).not.toContain(
      pinned("@aliou/pi-processes"),
    )
    expect(packagesOnLinux(DEFAULT_CONFIG)).toContain(pinned("@aliou/pi-processes"))
  })

  test("mcp is carried by Pi's built-in extension, so its switch changes no package", () => {
    expect(piPackages(withFeatures({ mcp: false }))).toEqual(piPackages(DEFAULT_CONFIG))
  })

  test("with every feature off only the provider extension remains", () => {
    const off = withFeatures({
      web: false,
      processes: false,
      todo: false,
      ask: false,
      computerUse: false,
      contextCompression: false,
      subagents: false,
      fff: false,
    })
    expect(piPackages(off)).toEqual([pinned("pi-provider-kimi-code")])
  })

  test("the web mode picks pi-web-kit only when asked for it, the provider offering web tools", () => {
    expect(piPackages(withFeatures({ web: "provider" }))).not.toContain(pinned("pi-web-kit"))
    expect(piPackages(withFeatures({ web: false }))).not.toContain(pinned("pi-web-kit"))
    expect(piPackages(withFeatures({ web: "pi-web-kit" }))).toContain(pinned("pi-web-kit"))
  })
})

describe("piPackages order and pi.enable", () => {
  test("the features follow the order of FEATURE_PACKAGES and the web kit comes last", () => {
    const config = withFeatures({ web: "pi-web-kit" })
    expect(packagesOnLinux(config)).toEqual(ALL_NAMES.map((name) => piPackageSource(name)))
  })

  test("pi.enable false loads nothing, whatever the features say", () => {
    const off: Config = { ...DEFAULT_CONFIG, pi: { ...DEFAULT_CONFIG.pi, enable: false } }
    expect(piPackages(off)).toEqual([])
    expect(
      piPackages({
        ...off,
        pi: { ...off.pi, features: { ...off.pi.features, web: "pi-web-kit" } },
      }),
    ).toEqual([])
  })
})

describe("the package tables", () => {
  const named = ALL_NAMES.toSorted()

  test("name exactly the packages the integration can enable and the npm MCP servers (opencode browse, Z.ai Vision), each at a minimum version", () => {
    // Pi installs neither: each MCP server runs its package through npx at its range, so they are
    // in the table for the updater and in no list of Pi packages.
    expect(Object.keys(PI_PACKAGE_VERSIONS).toSorted()).toEqual(
      [...named, BROWSE_PACKAGE, ZAI_VISION_PACKAGE].toSorted(),
    )
    for (const version of Object.values(PI_PACKAGE_VERSIONS))
      expect(version).toMatch(/^\^(?:[1-9]\d*\.0\.0|0\.[1-9]\d*\.0|0\.0\.\d+)$/)
  })

  test("the PyPI table holds browser-use and MiniMax's MCP server at a minimum version and names nothing Pi installs", () => {
    expect(PYPI_PACKAGE_VERSIONS).toEqual({
      "browser-use": pypiPins["browser-use"],
      "minimax-coding-plan-mcp": pypiPins["minimax-coding-plan-mcp"],
    })
    for (const version of Object.values(PYPI_PACKAGE_VERSIONS))
      expect(version).toMatch(/^>=\d+\.\d+\.\d+,<\d+\.\d+\.\d+$/)
    for (const name of Object.keys(PYPI_PACKAGE_VERSIONS))
      expect(Object.keys(PI_PACKAGE_VERSIONS)).not.toContain(name)
  })
})
