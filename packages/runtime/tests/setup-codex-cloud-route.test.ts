import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, readdir } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { Effect } from "effect"

import root from "../../../package.json" with { type: "json" }
import { CODEX_CLOUD_SETUP_COMMAND } from "../../core/src/setup/settings.ts"
import { run } from "../src/cli/program.ts"
import { CODEX_ASSET_VERSION } from "../src/setup/codex/assets.ts"
import { scratch } from "./setup-fixture.ts"

// A native Codex stand-in that answers the commands setup runs, writing what the real marketplace
// and plugin commands write: the marketplace and plugin entries, and the plugin cache.
const FAKE_CODEX = `
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { Effect } from "effect"
import { CODEX_ASSET_VERSION, CODEX_MARKETPLACE, CODEX_PLUGIN } from ${JSON.stringify(join(import.meta.dir, "../src/setup/codex/assets.ts"))}
import { CODEX_STARTUP_MARKETPLACE, codexStartupFiles } from ${JSON.stringify(join(import.meta.dir, "../src/setup/codex/startup.ts"))}

const args = process.argv.slice(2)
const home = process.env.CODEX_HOME
const line = args.join(" ")
const help = (usage, flags) => console.log("Usage: codex " + usage + "\\n\\nOptions:\\n" + flags.map((flag) => "      --" + flag).join("\\n"))
if (line === "--version") console.log("codex-cli 0.172.0")
else if (line === "plugin marketplace add --help") help("plugin marketplace add [OPTIONS] <SOURCE>", ["json"])
else if (line === "plugin add --help") help("plugin add [OPTIONS] <PLUGIN>", ["json"])
else if (line === "plugin list --help") help("plugin list [OPTIONS]", ["marketplace <NAME>", "json"])
else if (args[0] === "plugin" && args[1] === "marketplace" && args[2] === "add") {
  appendFileSync(join(home, "config.toml"), "\\n[marketplaces." + JSON.stringify(CODEX_MARKETPLACE) + "]\\nsource = " + JSON.stringify(args[3]) + '\\nsource_type = "local"\\n')
  console.log(JSON.stringify({ marketplaceName: CODEX_MARKETPLACE }))
} else if (line === "plugin add " + CODEX_PLUGIN + " --json") {
  const tree = join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent")
  for (const { path, content } of await Effect.runPromise(codexStartupFiles(home))) {
    if (!path.startsWith(tree + "/")) continue
    const target = join(home, "plugins", "cache", CODEX_MARKETPLACE, "holyagent", CODEX_ASSET_VERSION, path.slice(tree.length + 1))
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
  appendFileSync(join(home, "config.toml"), "\\n[plugins." + JSON.stringify(CODEX_PLUGIN) + "]\\nenabled = true\\n")
  console.log(JSON.stringify({ pluginId: CODEX_PLUGIN, version: CODEX_ASSET_VERSION }))
} else if (args[0] === "plugin" && args[1] === "list")
  console.log(JSON.stringify({ installed: [{ pluginId: CODEX_PLUGIN, enabled: true, version: CODEX_ASSET_VERSION }] }))
else {
  console.error("Unexpected native Codex operation: " + line)
  process.exit(1)
}
`

let home: string
let bin: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-codex-cloud-route-")
  home = made.directory
  remove = made.remove
  bin = join(home, "platform-bin")
  await mkdir(bin)
  await Bun.write(join(home, "fake-codex.ts"), FAKE_CODEX)
  const launcher = join(bin, "codex")
  await Bun.write(
    launcher,
    `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(home, "fake-codex.ts"))} "$@"\n`,
  )
  await chmod(launcher, 0o755)
})
afterEach(() => remove())

/** The public entry with a terminal attached and no way to answer: any prompt or TUI dies. */
const publicCli = (argv: ReadonlyArray<string>, extra: Record<string, string> = {}) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: home,
        env: {
          HOME: home,
          USERPROFILE: home,
          PATH: [bin, dirname(process.execPath)].join(delimiter),
          TERM: "xterm",
          ...extra,
        },
        terminal: { stdin: true, stdout: true },
        stdin: Effect.die("cloud setup must not read stdin"),
        setupTui: () => Effect.die("cloud setup must not open the TUI"),
      },
      "public",
    ),
  )

const CLOUD = ["setup", "codex", "--cloud", "--non-interactive", "--skip-ctx7"] as const
const nativeHome = () => join(home, ".codex")
const present = (...path: ReadonlyArray<string>) => Bun.file(join(...path)).exists()
const cached = (profile: string) =>
  join(profile, "plugins", "cache", "holyagent-local", "holyagent", CODEX_ASSET_VERSION)

describe("setup codex --cloud", () => {
  test("in an empty HOME configures ~/.codex and installs the plugin without prompting", async () => {
    const result = await publicCli(CLOUD)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    const config = await Bun.file(join(nativeHome(), "config.toml")).text()
    expect(config).toContain("holyagent")
    expect(await present(nativeHome(), "AGENTS.md")).toBe(true)
    expect(
      (await readdir(join(nativeHome(), "agents"))).some((name) => name.endsWith(".toml")),
    ).toBe(true)
    expect(await present(cached(nativeHome()), ".codex-plugin", "plugin.json")).toBe(true)
    expect(result.stdout).toContain(`~ cloud: Codex profile ${nativeHome()}`)
    expect(result.stdout).toContain("does not change a running managed session")
    expect(result.stdout).not.toContain("Restart Codex")
  })

  test("uses the environment's CODEX_HOME instead of ~/.codex", async () => {
    const profile = join(home, "environment-profile")
    const result = await publicCli(CLOUD, { CODEX_HOME: profile })
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await present(profile, "config.toml")).toBe(true)
    expect(await present(cached(profile), ".codex-plugin", "plugin.json")).toBe(true)
    expect(await present(nativeHome())).toBe(false)
  })

  test("--dry-run writes nothing and previews the ctx7 step", async () => {
    const result = await publicCli(["setup", "codex", "--cloud", "--non-interactive", "--dry-run"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain("~ ctx7: apply will reuse or install")
    expect(await readdir(home)).toEqual(["fake-codex.ts", "platform-bin"])
  })

  test("keeps an existing user config and refuses a conflicting AGENTS.md like the native setup", async () => {
    const config = '[notice]\nhide_full_access_warning = true\n\n[profiles.mine]\nmodel = "x"\n'
    await mkdir(nativeHome(), { recursive: true })
    await Bun.write(join(nativeHome(), "config.toml"), config)
    const merged = await publicCli(CLOUD)
    expect(merged.code, merged.stdout + merged.stderr).toBe(0)
    const written = Bun.TOML.parse(await Bun.file(join(nativeHome(), "config.toml")).text()) as {
      notice?: Record<string, unknown>
      profiles?: Record<string, unknown>
    }
    expect(written.notice).toEqual({ hide_full_access_warning: true })
    expect(written.profiles).toMatchObject({ mine: { model: "x" } })

    const other = join(home, "other")
    await mkdir(other)
    await Bun.write(join(other, "AGENTS.md"), "# My own instructions\n")
    const cloud = await publicCli(CLOUD, { CODEX_HOME: other })
    const native = await publicCli(
      ["setup", "codex", "--non-interactive", "--skip-ctx7", "--dry-run"],
      { CODEX_HOME: other },
    )
    expect(native.code).toBe(1)
    expect(cloud.code).toBe(native.code)
    expect(await Bun.file(join(other, "AGENTS.md")).text()).toBe("# My own instructions\n")
    expect(await present(other, "config.toml")).toBe(false)
  })

  test("a missing platform Codex fails with the managed-environment hint and no writes", async () => {
    const result = await publicCli(CLOUD, { PATH: dirname(process.execPath) })
    expect(result.code).toBe(1)
    expect(result.stdout).toContain("Do not install or update Codex inside a managed environment")
    expect(await present(nativeHome())).toBe(false)
  })

  test("the public help lists --cloud with the setup-script line", async () => {
    const help = await publicCli(["setup", "codex", "--help"])
    expect(help.code).toBe(0)
    expect(help.stdout).toContain("  --cloud ")
    expect(help.stdout).toContain(CODEX_CLOUD_SETUP_COMMAND)
  })
})

describe("CODEX_CLOUD_SETUP_COMMAND", () => {
  test("pins this package version and runs from the home directory", () => {
    expect(CODEX_CLOUD_SETUP_COMMAND).toBe(
      `(cd ~ && bunx --bun holyagent@${root.version} setup codex --cloud --non-interactive)`,
    )
  })
})
