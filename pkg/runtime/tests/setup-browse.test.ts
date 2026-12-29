import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import { CAPABILITIES } from "@holyagent/core/config/capabilities.ts"
import {
  BROWSE_EXTENSION_IDS,
  browsePairCommand,
  BROWSE_PAIR_FIX,
  BROWSE_SPECIFIER,
  browseDataDirectory,
  browsePairingFile,
  browserDirectories,
  describeBrowseState,
  describePairing,
  findBrowseExtension,
  readBrowsePairing,
} from "@holyagent/core/setup/browse.ts"
import { reportBrowserUse } from "@holyagent/core/setup/browser-use.ts"
import { doctor } from "@holyagent/core/setup/doctor.ts"
import { chooseForm } from "@holyagent/core/setup/form.ts"
import { setup } from "@holyagent/core/setup/steps.ts"
import { Effect } from "effect"

import { packageRunner } from "../../core/src/setup/package-runner.ts"
import {
  BROWSE_LAST_SEEN_TEXT,
  fakeShell,
  scratch,
  writeBrowsePairing,
  writeCompleteSettings,
} from "./setup-fixture.ts"

let home: string
let project: string
// A file standing in for the Chromium executable a person configured, which has to exist.
let chromiumPath: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-browse-")
  home = join(made.directory, "home")
  project = join(made.directory, "project")
  await mkdir(project, { recursive: true })
  await writeCompleteSettings(join(home, ".claude"))
  chromiumPath = join(made.directory, "chromium")
  await writeFile(chromiumPath, "")
  remove = made.remove
})
afterEach(() => remove())

const write = async (file: string, content: unknown) => {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, typeof content === "string" ? content : JSON.stringify(content))
}
const setConfig = (config: unknown) => write(join(home, ".holyagent", "config.json"), config)

const TOKEN = "B".repeat(43)

const BROWSER_USE = CAPABILITIES.find((capability) => capability.name === "browser-use")
if (BROWSER_USE === undefined) throw new Error("the registry has no browser-use capability")

// `node --version` answers with `node`, which the capability's Node.js need reads.
const shell = (
  commands: ReadonlyArray<string> = ["bun", "ctx7", "pi", "node", "npx", "uvx"],
  node: string = "v22.19.0",
) =>
  fakeShell({
    commands,
    respond: (line) => (line === "node --version" ? { stdout: `${node}\n` } : undefined),
  })

const report = (
  form: "headless" | "normal",
  env: Record<string, string> = { DISPLAY: ":0" },
  commands?: ReadonlyArray<string>,
  node?: string,
  platform?: string,
  surface: "standalone" | "t3" | "unknown" = "standalone",
) =>
  Effect.runPromise(
    reportBrowserUse(
      { HOME: home, ...env },
      {
        scope: "user",
        cwd: project,
        dryRun: false,
        form,
        ...(surface === "unknown" ? {} : { surface }),
      },
      platform,
    ).pipe(Effect.provide(shell(commands, node).layer)),
  )

// A data folder whose name no file system can open: reading the pairing file in it fails, for every
// user on every platform, which a mode bit would not do for root.
const UNREADABLE = { OPENCODE_BROWSER_HOME: "/holyagent-unreadable\0browse" }

// A browser profile that has the browse extension, in the folder the scan reads on this platform.
const installExtension = async (options: { readonly disabled?: boolean } = {}) => {
  const [chrome] = browserDirectories({ HOME: home })
  if (chrome === undefined) throw new Error("no browser directories")
  await write(join(chrome.directory, "Local State"), {
    profile: { info_cache: { "Profile 1": { name: "Work" } } },
  })
  await write(join(chrome.directory, "Profile 1", "Preferences"), {
    extensions: {
      settings: {
        [BROWSE_EXTENSION_IDS[0] ?? ""]: options.disabled === true ? { disable_reasons: [1] } : {},
      },
    },
  })
  return chrome.directory
}

describe("where browse keeps its pairings", () => {
  test("follows browse's own rules: its home variable, an absolute XDG_DATA_HOME, else ~/.local/share", () => {
    expect(browseDataDirectory({ HOME: "/h" })).toBe(join("/h", ".local", "share", "browse"))
    expect(browseDataDirectory({ HOME: "/h", XDG_DATA_HOME: "/data" })).toBe(
      join("/data", "browse"),
    )
    // A relative XDG_DATA_HOME is ignored, as browse ignores it.
    expect(browseDataDirectory({ HOME: "/h", XDG_DATA_HOME: "data" })).toBe(
      join("/h", ".local", "share", "browse"),
    )
    expect(browseDataDirectory({ HOME: "/h", OPENCODE_BROWSER_HOME: "/elsewhere" })).toBe(
      "/elsewhere",
    )
    expect(browseDataDirectory({ HOME: "/h", OPENCODE_BROWSER_HOME: "" })).toBe(
      join("/h", ".local", "share", "browse"),
    )
    expect(browsePairingFile({ HOME: "/h" })).toBe(
      join("/h", ".local", "share", "browse", "browser-tokens.json"),
    )
  })
})

describe("reading the browsers paired with browse", () => {
  const read = () => Effect.runPromise(readBrowsePairing({ HOME: home }))

  test("no file, an empty file and a file that is not an object are no pairing", async () => {
    expect(await read()).toEqual({ state: "unpaired" })
    await write(browsePairingFile({ HOME: home }), "")
    expect(await read()).toEqual({ state: "unpaired" })
    await write(browsePairingFile({ HOME: home }), "not json")
    expect(await read()).toEqual({ state: "unpaired" })
    await write(browsePairingFile({ HOME: home }), "[1, 2]")
    expect(await read()).toEqual({ state: "unpaired" })
  })

  test("an entry browse itself would drop (no valid token) is not a pairing", async () => {
    await write(browsePairingFile({ HOME: home }), {
      short: { token: "too-short", name: "Chrome" },
      none: { name: "Edge" },
      scalar: 3,
    })
    expect(await read()).toEqual({ state: "unpaired" })
  })

  test("a pairing is a browser with its profile key, and its name and last sighting once it connected", async () => {
    await write(browsePairingFile({ HOME: home }), {
      Default: { token: TOKEN, pairedAt: 1, extra: "kept by browse" },
      "Profile 1": { token: TOKEN, lastSeen: 1_700_000_000_000, id: "edge-desk", name: "Edge" },
    })
    const found = await read()
    expect(found).toEqual({
      state: "paired",
      browsers: [
        { key: "Default", pairedAt: 1 },
        { key: "Profile 1", id: "edge-desk", name: "Edge", lastSeen: 1_700_000_000_000 },
      ],
    })
    expect(JSON.stringify(found)).not.toContain(TOKEN)
    expect(describePairing(found)).toBe(
      `2 browsers paired with browse (stored; current profile not verified): Default, not connected yet; Edge, last seen ${BROWSE_LAST_SEEN_TEXT}`,
    )
  })
})

describe("finding the browse extension in the browsers' profiles", () => {
  test("finds the store extension or the unpacked build in a profile, enabled or not", async () => {
    expect(await Effect.runPromise(findBrowseExtension({ HOME: home }))).toEqual([])
    await installExtension()
    expect(await Effect.runPromise(findBrowseExtension({ HOME: home }))).toEqual([
      { browser: "Google Chrome", profile: "Profile 1", enabled: true },
    ])
    await installExtension({ disabled: true })
    expect(await Effect.runPromise(findBrowseExtension({ HOME: home }))).toEqual([
      { browser: "Google Chrome", profile: "Profile 1", enabled: false },
    ])
  })

  test("a profile with other extensions, or files that are not JSON, shows nothing", async () => {
    const [chrome] = browserDirectories({ HOME: home })
    const directory = chrome?.directory ?? ""
    await write(join(directory, "Local State"), "not json")
    await write(join(directory, "Default", "Preferences"), {
      extensions: { settings: { abcdefghijklmnopabcdefghijklmnop: {} } },
    })
    await write(join(directory, "Default", "Secure Preferences"), "{ broken")
    expect(await Effect.runPromise(findBrowseExtension({ HOME: home }))).toEqual([])
  })
})

describe("holyagent doctor on browse", () => {
  const run = (
    form: "headless" | "normal",
    env: Record<string, string>,
    commands?: string[],
    node?: string,
    surface: "standalone" | "t3" | "unknown" = "standalone",
  ) =>
    Effect.runPromise(
      doctor(
        { HOME: home, HOLYAGENT_HOST: "pi", ...env },
        {
          fix: false,
          cwd: project,
          scope: "user",
          form: chooseForm(env, form, "linux"),
          ...(surface === "unknown" ? {} : { piSurface: surface }),
        },
      ).pipe(Effect.provide(shell(commands, node).layer)),
    )
  const lines = (result: { readonly lines: ReadonlyArray<string> }) =>
    result.lines.filter((line) => line.includes("browser-use"))

  test("normal form: the capability line, then the pairing line", async () => {
    await writeBrowsePairing(home)
    const result = await run("normal", { DISPLAY: ":0" })
    expect(lines(result)).toEqual([
      "ok   pi capability browser-use: normal form, specialists, nothing to install",
      `ok   pi capability browser-use pairing: 1 browser paired with browse (stored; current profile not verified): Chrome, last seen ${BROWSE_LAST_SEEN_TEXT}`,
    ])
  })

  test("a missing npx is reported as a failing need with its fix, not dropped", async () => {
    await writeBrowsePairing(home)
    const result = await run("normal", { DISPLAY: ":0" }, ["bun", "ctx7", "pi", "node"])
    expect(lines(result)[0]).toBe(
      "FAIL pi capability browser-use: needs npx on PATH; install Node.js from https://nodejs.org, which ships npx",
    )
    expect(result.ok).toBe(false)
  })

  test("a node older than browse's 22.19 is a failing need, and 22.19 itself is fine", async () => {
    const old = await run("normal", { DISPLAY: ":0" }, undefined, "v22.18.9")
    expect(lines(old)[0]).toStartWith(
      "FAIL pi capability browser-use: needs Node.js 22.19.0 or newer, but /fake/bin/node is 22.18.9;",
    )
    expect(old.ok).toBe(false)
    const exact = await run("normal", { DISPLAY: ":0" }, undefined, "v22.19.0")
    expect(lines(exact)[0]).toStartWith("ok   pi capability browser-use: normal form")
    const silent = await run("normal", { DISPLAY: ":0" }, undefined, "hello")
    expect(lines(silent)[0]).toContain("did not report a version for --version")
  })

  test("a missing uvx is a failing need with its fix, and so is a missing Chromium", async () => {
    const chromium = { HOLYAGENT_CHROMIUM_PATH: chromiumPath }
    const noUvx = await run("headless", chromium, ["bun", "ctx7", "pi", "node", "npx"])
    expect(lines(noUvx)[0]).toBe(
      "FAIL pi capability browser-use: needs uvx on PATH; install uv from https://docs.astral.sh/uv/, which ships uvx and provides the Python 3.11 or newer that browser-use needs",
    )
    expect(noUvx.ok).toBe(false)
    const noChromium = await run("headless", { PLAYWRIGHT_BROWSERS_PATH: join(home, "none") })
    expect(lines(noChromium)[0]).toStartWith(
      "FAIL pi capability browser-use: needs a Chromium; set HOLYAGENT_CHROMIUM_PATH to a Chromium executable",
    )
    expect(noChromium.ok).toBe(false)
    // Neither is a need of the normal form.
    const normal = await run("normal", { DISPLAY: ":0" }, ["bun", "ctx7", "pi", "node", "npx"])
    expect(lines(normal)[0]).toStartWith("ok   pi capability browser-use: normal form")
  })

  test("a configured Chromium path that does not exist is a failing need that names it, under the old variable too", async () => {
    const missing = join(home, "no", "chromium")
    for (const variable of ["HOLYAGENT_CHROMIUM_PATH", "PLAYWRIGHT_MCP_EXECUTABLE_PATH"]) {
      const report = await run("headless", { [variable]: missing })
      expect(lines(report)[0]).toStartWith(
        `FAIL pi capability browser-use: needs a Chromium; ${variable} is set to ${missing}, which does not exist; set HOLYAGENT_CHROMIUM_PATH to a Chromium executable`,
      )
      expect(report.ok).toBe(false)
    }
    const legacy = await run("headless", { PLAYWRIGHT_MCP_EXECUTABLE_PATH: chromiumPath })
    expect(lines(legacy)[0]).toStartWith("ok   pi capability browser-use: headless form")
  })
})

describe("holyagent setup on browse", () => {
  test("normal form: an installed extension that is not paired is told apart from a missing one", async () => {
    await installExtension()
    const lines = await report("normal")
    expect(lines).toHaveLength(2)
    expect(lines[1]).toStartWith(
      "~ browser-use: the browse extension is installed (Google Chrome, profile Profile 1) but no browser is paired with browse",
    )
    expect(lines[1]).toContain(BROWSE_PAIR_FIX)
    await installExtension({ disabled: true })
    expect((await report("normal"))[1]).toContain("Google Chrome, profile Profile 1, disabled")
  })

  test("a pairing file that cannot be read is a line, not a failure of the setup step", async () => {
    const lines = await report("normal", { DISPLAY: ":0", ...UNREADABLE })
    expect(lines).toHaveLength(2)
    expect(lines[1]).toStartWith(
      "~ browser-use: cannot tell whether a browser is paired: cannot read",
    )
    // Doctor says the same as a FAIL line (see the pairing line above).
  })

  test("with the MCP extension off it says no server is registered and reads no pairing", async () => {
    await setConfig({ pi: { features: { mcp: false } } })
    await writeBrowsePairing(home)
    expect(await report("normal")).toEqual([
      "~ browser-use: normal form; pi.features.mcp is false, so the MCP server is not registered and screen specialists get none of its tools",
    ])
    expect(await report("headless", { HOLYAGENT_CHROMIUM_PATH: chromiumPath })).toEqual([
      "~ browser-use: Pi MCP is off, so the headless browser server is not started",
    ])
  })

  test("where the system gives agents a screen, it turns off the Browse that setup had set up and keeps what is the person's", async () => {
    const receipt = join(home, ".holyagent", "browse-setup.json")
    await write(receipt, JSON.stringify({ version: "0.3.0" }))
    await writeBrowsePairing(home)
    const inForm = (dryRun: boolean) =>
      Effect.runPromise(
        reportBrowserUse(
          { HOME: home, DISPLAY: ":0" },
          { dryRun, cwd: project, scope: "user", form: "system" },
          "linux",
        ).pipe(Effect.provide(shell().layer)),
      )
    const none =
      "~ browser-use: not offered in the system form (this system gives agents a screen of their own); screen specialists get no tools of it here"
    const dry = await inForm(true)
    expect(dry).toEqual([none, expect.stringContaining("would turn off the OpenCode Browse")])
    expect(await Bun.file(receipt).exists()).toBe(true)
    expect(await inForm(false)).toEqual([
      none,
      expect.stringContaining("- browser-use: turned off the OpenCode Browse"),
    ])
    expect(await Bun.file(receipt).exists()).toBe(false)
    expect(await inForm(false)).toEqual([none])
    expect((await report("normal"))[1]).toContain("1 browser paired with browse")
  })

  test("headless T3 reports its Preview tools without probing a standalone browser", async () => {
    const env = { HOLYAGENT_CHROMIUM_PATH: join(home, "missing") }
    const commands = ["bun", "ctx7", "pi", "node"]
    expect(await report("headless", env, commands, undefined, "linux", "t3")).toEqual([
      "~ T3 Preview: T3 Code provides the headless browser through the Preview tools in its Pi threads",
    ])
    const hosted = { ...env, HOLYAGENT_T3_HOSTED: "1" }
    expect(await report("headless", hosted, commands, undefined, "linux", "unknown")).toEqual([
      "~ T3 Preview: T3 Code provides the headless browser through the Preview tools in its Pi threads",
    ])
    expect(await report("headless", env, commands, undefined, "linux", "unknown")).toEqual([
      "~ headless browser: T3-hosted Pi uses T3 Preview; only standalone Pi launches browser-use and needs uvx and Chromium",
    ])
  })

  test("on Linux, no graphical session is reported as a need of the normal form", async () => {
    await writeBrowsePairing(home)
    const lines = await report("normal", {}, undefined, undefined, "linux")
    expect(lines).toContain(
      "~ browser-use: needs a graphical session (no DISPLAY or WAYLAND_DISPLAY)",
    )
  })

  test("macOS has a graphical session without DISPLAY, so none is a need there", async () => {
    await writeBrowsePairing(home)
    expect(await report("normal", {}, undefined, undefined, "darwin")).not.toContain(
      "~ browser-use: needs a graphical session (no DISPLAY or WAYLAND_DISPLAY)",
    )
  })

  test("the capability off, or pi.enable false, has no line", async () => {
    await setConfig({ pi: { features: { browserUse: false } } })
    expect(await report("normal")).toEqual([])
    await setConfig({ pi: { enable: false } })
    expect(await report("normal")).toEqual([])
  })

  test("the whole setup run carries the lines and writes no MCP file", async () => {
    await writeBrowsePairing(home)
    const result = await Effect.runPromise(
      setup(
        { HOME: home, HOLYAGENT_HOST: "pi", DISPLAY: ":0" },
        {
          subagentCacheTtl: "1h",
          dryRun: true,
          skipCtx7: true,
          cwd: project,
          form: chooseForm({ DISPLAY: ":0" }, "normal", "linux"),
        },
      ).pipe(Effect.provide(shell().layer)),
    )
    expect(result.lines.filter((line) => line.includes("browser-use"))).toHaveLength(2)
    expect(await Bun.file(join(home, ".pi", "agent", "mcp.json")).exists()).toBe(false)
  })
})

test.each([
  [
    "/tmp/bunx-1275120565-holyagent@dev/node_modules/holyagent",
    "bunx",
    ["bunx", "--package", `@opencode/browse@${BROWSE_SPECIFIER}`, "browse", "pair"],
  ],
  [
    "/home/person/.bun/install/cache/.bunx-1000/holyagent@dev/node_modules/holyagent",
    "bunx",
    ["bunx", "--package", `@opencode/browse@${BROWSE_SPECIFIER}`, "browse", "pair"],
  ],
  [
    "/home/person/.bun/install/global/node_modules/holyagent",
    "bunx",
    ["bunx", "--package", `@opencode/browse@${BROWSE_SPECIFIER}`, "browse", "pair"],
  ],
  [
    "/home/person/.npm/_npx/abc/node_modules/holyagent",
    "npm",
    [
      "npm",
      "exec",
      "--yes",
      `--package=@opencode/browse@${BROWSE_SPECIFIER}`,
      "--",
      "browse",
      "pair",
    ],
  ],
  [
    "/home/person/.local/share/mise/installs/npm-holyagent/0.4.0/lib/node_modules/holyagent",
    "mise",
    ["mise", "exec", `npm:@opencode/browse@${BROWSE_SPECIFIER}`, "--", "browse", "pair"],
  ],
  ["/custom/location/node_modules/holyagent", "unknown", undefined],
] as const)(
  "Browse uses the observed runner for %s with no global install",
  (root, expected, command) => {
    const runner = packageRunner(root, { HOME: "/home/person" })
    expect(runner).toBe(expected)
    expect(browsePairCommand(runner)).toEqual(command)
    const detected = describeBrowseState({ state: "missing", scanned: ["Chrome"] }, runner)
    if (command === undefined) {
      expect(detected.fix).toContain("could not identify the runner")
      expect(detected.fix).not.toContain("npx")
    } else expect(detected.fix).toContain(command.join(" "))
    expect(detected.fix).not.toContain("browse install")
  },
)
