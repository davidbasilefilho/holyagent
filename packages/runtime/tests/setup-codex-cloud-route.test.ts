import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, readdir } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { Effect } from "effect"

import { Context7ProbeTransport } from "../../core/src/setup/ctx7-anonymous.ts"
import { CODEX_CLOUD_SETUP_COMMAND } from "../../core/src/setup/settings.ts"
import { run } from "../src/cli/program.ts"
import { CODEX_ASSET_VERSION, CODEX_MARKETPLACE, CODEX_PLUGIN } from "../src/setup/codex/assets.ts"
import { CODEX_STARTUP_MARKETPLACE } from "../src/setup/codex/startup.ts"
import { installPrograms, scratch } from "./setup-fixture.ts"

// A native Codex stand-in that answers the commands setup runs, writing what the real marketplace
// and plugin commands write: the marketplace and plugin entries, and the plugin cache. It imports
// only node: modules, so it needs no package install and no network.
const FAKE_CODEX = `
import { appendFile, cp } from "node:fs/promises";
import { join } from "node:path";
const [verb, sub, target] = process.argv.slice(2);
const home = process.env.CODEX_HOME;
const market = ${JSON.stringify(CODEX_MARKETPLACE)};
const plugin = ${JSON.stringify(CODEX_PLUGIN)};
const version = ${JSON.stringify(CODEX_ASSET_VERSION)};
if (verb === "--version") console.log("codex-cli 0.172.0");
else if (process.argv.includes("--help"))
  console.log("Usage: codex plugin " + (sub === "marketplace" ? "marketplace add [OPTIONS] source" : sub + " [OPTIONS] plugin") + "\\n  --json\\n  --marketplace <NAME>");
else if (verb === "plugin" && sub === "marketplace") {
  await appendFile(join(home, "config.toml"), '\\n[marketplaces."' + market + '"]\\nsource = ' + JSON.stringify(process.argv[5]) + '\\nsource_type = "local"\\n');
  console.log(JSON.stringify({ marketplaceName: market }));
} else if (verb === "plugin" && sub === "add") {
  await cp(join(home, ${JSON.stringify(CODEX_STARTUP_MARKETPLACE)}, "plugins", "holyagent"), join(home, "plugins", "cache", market, "holyagent", version), { recursive: true });
  await appendFile(join(home, "config.toml"), '\\n[plugins."' + plugin + '"]\\nenabled = true\\n');
  console.log(JSON.stringify({ pluginId: target, version }));
} else if (verb === "plugin" && sub === "list")
  console.log(JSON.stringify({ installed: [{ pluginId: plugin, enabled: true, version }] }));
else process.exit(29);
`

/**
 * What the public Context7 service answers once its monthly allowance is spent: the CLI prints the
 * service's message and exits 1 on the library lookup.
 */
const QUOTA_SPENT = Context7ProbeTransport.of({
  run: ({ args }) =>
    Effect.succeed(
      args[0] === "--version"
        ? { exitCode: 0, stdout: "0.13.3", stderr: "" }
        : {
            exitCode: 1,
            stdout: "",
            stderr:
              "✖ Monthly quota exceeded. Create a free API key at https://context7.com/dashboard for more requests.",
          },
    ),
})

let home: string
let bin: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-codex-cloud-route-")
  home = made.directory
  remove = made.remove
  bin = join(home, "platform-bin")
  await mkdir(bin)
  const stub = join(home, "fake-codex.js")
  await Bun.write(stub, FAKE_CODEX)
  const launcher = join(bin, process.platform === "win32" ? "codex.cmd" : "codex")
  await Bun.write(
    launcher,
    process.platform === "win32"
      ? `@echo off\r\n"${process.execPath}" "${stub}" %*\r\nexit /b %errorlevel%\r\n`
      : `#!/bin/sh\nexec "${process.execPath}" "${stub}" "$@"\n`,
  )
  await chmod(launcher, 0o755)
})
afterEach(() => remove())

/** The public entry with a terminal attached and no way to answer: any prompt or TUI dies. */
const publicCli = (
  argv: ReadonlyArray<string>,
  extra: Record<string, string> = {},
  probe?: typeof QUOTA_SPENT,
) => {
  const program = run(
    argv,
    {
      cwd: home,
      env: {
        HOME: home,
        USERPROFILE: home,
        PATH: [bin, dirname(process.execPath)].join(delimiter),
        PATHEXT: process.platform === "win32" ? ".COM;.EXE;.BAT;.CMD" : undefined,
        SystemRoot: process.env["SystemRoot"],
        WINDIR: process.env["WINDIR"],
        TERM: "xterm",
        ...extra,
      },
      terminal: { stdin: true, stdout: true },
      stdin: Effect.die("cloud setup must not read stdin"),
      setupTui: () => Effect.die("cloud setup must not open the TUI"),
    },
    "public",
  )
  return Effect.runPromise(
    probe === undefined
      ? program
      : program.pipe(Effect.provideService(Context7ProbeTransport, probe)),
  )
}

const CLOUD = ["setup", "codex", "--cloud", "--non-interactive", "--skip-ctx7"] as const
const CLOUD_NOTE = "~ cloud: a failed step above does not fail this run (exit 0)"
const QUOTA_LINE =
  "! ctx7: anonymous ctx7 library lookup failed: the public usage quota was exceeded"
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
    expect(result.stdout).not.toContain(CLOUD_NOTE)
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
    expect((await readdir(home)).toSorted()).toEqual(["fake-codex.js", "platform-bin"])
  })

  test("keeps an existing user config", async () => {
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
  })

  test("says nothing about the release channel, which only the Claude Code cloud line follows", async () => {
    const result = await publicCli(CLOUD)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).not.toContain("channel:")
    expect(await present(home, ".holyagent", "config.json")).toBe(false)
  })

  test("the public help gives each target its own --cloud text, with the Codex line and exit rule", async () => {
    const codex = await publicCli(["setup", "codex", "--help"])
    expect(codex.code).toBe(0)
    expect(codex.stdout).toContain("  --cloud ")
    expect(codex.stdout).toContain("Codex Cloud environment")
    expect(codex.stdout).not.toContain("claude.ai")
    expect(codex.stdout).toContain(CODEX_CLOUD_SETUP_COMMAND)
    // No record or report exists for a Codex run, so its line does not hide a failed bunx.
    expect(codex.stdout).not.toContain("|| true")
    expect(codex.stdout).toContain("the run exits 0")
    expect(codex.stdout).toContain("experimental")
    expect(codex.stdout).toContain("test and fix pull requests are welcome")
    const claude = await publicCli(["setup", "claude", "--help"])
    expect(claude.code).toBe(0)
    expect(claude.stdout).toContain("claude.ai cloud session")
    expect(claude.stdout).not.toContain("Codex Cloud")
  })
})

describe("setup codex --cloud never prompts", () => {
  // The environment's setup script has no one to answer, and the terminal checks of the public
  // entry hold the interactive screen open for a plain `setup codex`. The cloud branch has to sit
  // above them, with other flags too: `--form normal` asks for the screen by name.
  test.each([
    ["alone", ["setup", "codex", "--cloud", "--skip-ctx7"]],
    ["with --form normal", ["setup", "codex", "--cloud", "--form", "normal", "--skip-ctx7"]],
    ["with --force", ["setup", "codex", "--cloud", "--force", "--skip-ctx7"]],
  ] as const)("%s, with a terminal attached", async (_name, argv) => {
    const result = await publicCli(argv)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain("~ cloud: Codex profile")
    expect(await present(cached(nativeHome()), ".codex-plugin", "plugin.json")).toBe(true)
  })

  test("while the same terminal reaches the screen without --cloud", async () => {
    // A remote session skips the local browser and desktop-app probes, which a Windows runner with
    // a display would otherwise run before the screen, as Linux without DISPLAY already does.
    const result = await publicCli(["setup", "codex", "--skip-ctx7"], {
      SSH_CONNECTION: "203.0.113.1 50000 203.0.113.2 22",
    })
    expect(result.code).toBe(4)
    expect(result.stderr).toContain("cloud setup must not open the TUI")
    expect(await present(nativeHome())).toBe(false)
  })
})

describe("a failed step in a cloud setup run", () => {
  // A cloud run must not fail the environment's script over one failed step, so it reports the
  // failure and exits 0. Outside --cloud the same failure exits 1.
  test("exits 0 with the ! line, the note and the profile written when the ctx7 check fails", async () => {
    await installPrograms(home)
    const result = await publicCli(
      ["setup", "codex", "--cloud", "--non-interactive"],
      {},
      QUOTA_SPENT,
    )
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain(QUOTA_LINE)
    expect(result.stdout).toContain(CLOUD_NOTE)
    expect(result.stdout).toContain("the environment still starts")
    expect(await present(cached(nativeHome()), ".codex-plugin", "plugin.json")).toBe(true)
  })

  test("without --cloud the same ctx7 failure exits 1 and prints no note", async () => {
    await installPrograms(home)
    const result = await publicCli(["setup", "codex", "--non-interactive"], {}, QUOTA_SPENT)
    expect(result.code).toBe(1)
    expect(result.stdout).toContain(QUOTA_LINE)
    expect(result.stdout).not.toContain(CLOUD_NOTE)
  })

  test("a missing platform Codex exits 0 with the managed-environment hint and no writes", async () => {
    const result = await publicCli(CLOUD, { PATH: dirname(process.execPath) })
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain("! Codex setup: ")
    expect(result.stdout).toContain("Do not install or update Codex inside a managed environment")
    expect(result.stdout).toContain(CLOUD_NOTE)
    expect(await present(nativeHome())).toBe(false)
    const native = await publicCli(["setup", "codex", "--non-interactive", "--skip-ctx7"], {
      PATH: dirname(process.execPath),
    })
    expect(native.code).toBe(1)
  })

  test("a conflicting AGENTS.md exits 0 without writes, where native setup exits 1", async () => {
    const other = join(home, "other")
    await mkdir(other)
    await Bun.write(join(other, "AGENTS.md"), "# My own instructions\n")
    const cloud = await publicCli(CLOUD, { CODEX_HOME: other })
    expect(cloud.code, cloud.stdout + cloud.stderr).toBe(0)
    expect(cloud.stdout).toContain("! ")
    expect(cloud.stdout).toContain(CLOUD_NOTE)
    const native = await publicCli(
      ["setup", "codex", "--non-interactive", "--skip-ctx7", "--dry-run"],
      { CODEX_HOME: other },
    )
    expect(native.code).toBe(1)
    expect(await Bun.file(join(other, "AGENTS.md")).text()).toBe("# My own instructions\n")
    expect(await present(other, "config.toml")).toBe(false)
  })

  test("a non-empty AGENTS.override.md exits 0 without writes, and --force does not lift it", async () => {
    const other = join(home, "other")
    await mkdir(other)
    await Bun.write(join(other, "AGENTS.override.md"), "# Override\n")
    for (const force of [[], ["--force"]]) {
      const result = await publicCli([...CLOUD, ...force], { CODEX_HOME: other })
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(result.stdout).toContain("AGENTS.override.md")
      expect(result.stdout).toContain(CLOUD_NOTE)
      expect(await present(other, "config.toml")).toBe(false)
      expect(await present(other, "AGENTS.md")).toBe(false)
    }
  })
})

describe("CODEX_CLOUD_SETUP_COMMAND", () => {
  test("runs latest from the home directory, and a failed run fails the script, which its log shows", () => {
    expect(CODEX_CLOUD_SETUP_COMMAND).toBe(
      "(cd ~ && bunx --bun holyagent@latest setup codex --cloud --non-interactive)",
    )
  })
})
