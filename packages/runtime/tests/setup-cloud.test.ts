import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { CLOUD_SETUP_COMMAND } from "../src/setup/settings.ts"
import { installPrograms, scratch } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-setup-cloud-")
  home = made.directory
  remove = made.remove
})
afterEach(() => remove())

const settingsFile = () => join(home, "claude", "settings.json")
const readSettings = async () => (await Bun.file(settingsFile()).json()) as Record<string, unknown>

const environment = (extra: Record<string, string>) => ({
  HOME: home,
  USERPROFILE: home,
  CLAUDE_CONFIG_DIR: join(home, "claude"),
  PATH: dirname(process.execPath),
  TERM: "xterm",
  ...extra,
})

/** The public entry with a terminal attached and no way to read an answer: any prompt dies. */
const publicCli = (argv: ReadonlyArray<string>, extra: Record<string, string> = {}) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: home,
        env: environment(extra),
        terminal: { stdin: true, stdout: true },
        stdin: Effect.die("cloud setup must not read stdin"),
        setupTui: () => Effect.die("cloud setup must not open the TUI"),
      },
      "public",
    ),
  )

/** The internal entry, which carries `doctor` for the Claude Code settings. */
const internalCli = (argv: ReadonlyArray<string>, extra: Record<string, string> = {}) =>
  Effect.runPromise(
    run(argv, {
      cwd: home,
      env: environment(extra),
      stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
    }),
  )

const CLOUD_ARGS = ["setup", "claude", "--cloud", "--non-interactive", "--skip-ctx7"] as const
const COMPACTION = { autoCompactWindow: 400000, env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97" } }
const BASE = {
  attribution: { commit: "", pr: "", sessionUrl: false },
  subagentPromptCacheTtl: "1h",
  modelSettings: {
    "claude-opus-5-5": { effortLevel: "high" },
    "claude-fable-5-2": { effortLevel: "high" },
    "claude-sonnet-5-5": { effortLevel: "xhigh" },
  },
}
const SCRIPT = CLOUD_SETUP_COMMAND

describe("holyagent setup claude --cloud", () => {
  test("in an empty HOME writes the keys and the compaction default, no marketplace or plugin entry, and never prompts", async () => {
    const result = await publicCli(CLOUD_ARGS)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    // An exact match: no extraKnownMarketplaces, enabledPlugins or includeGitInstructions.
    expect(await readSettings()).toEqual({ ...BASE, ...COMPACTION })
    expect(result.stdout).toContain(
      "~ cloud: marketplace and plugin entries are not written, because claude.ai installs the plugin",
    )
  })

  test("is chosen by CLAUDE_CODE_REMOTE=true without the flag", async () => {
    const result = await publicCli(["setup", "claude", "--non-interactive", "--skip-ctx7"], {
      CLAUDE_CODE_REMOTE: "true",
    })
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readSettings()).toEqual({ ...BASE, ...COMPACTION })
  })

  test("without it, a local setup writes the plugin entries as well", async () => {
    const result = await publicCli(["setup", "claude", "--non-interactive", "--skip-ctx7"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    const settings = await readSettings()
    expect(settings).toMatchObject({ ...BASE, ...COMPACTION })
    expect(settings).toHaveProperty("enabledPlugins", { "holyagent@holyagent": true })
    expect(settings).toHaveProperty("extraKnownMarketplaces.holyagent")
    expect(result.stdout).not.toContain("~ cloud:")
  })

  test("is repeatable and leaves the file alone the second time", async () => {
    expect((await publicCli(CLOUD_ARGS)).code).toBe(0)
    const first = await Bun.file(settingsFile()).text()
    const again = await publicCli(CLOUD_ARGS)
    expect(again.code).toBe(0)
    expect(again.stdout).toEndWith("no changes\n")
    expect(await Bun.file(settingsFile()).text()).toBe(first)
  })

  test("never writes over a value the user set, in the window or in the env object", async () => {
    await Bun.write(
      settingsFile(),
      JSON.stringify({
        autoCompactWindow: 300000,
        env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "90", KEEP: "me" },
      }),
    )
    const result = await publicCli(CLOUD_ARGS)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain("~ autoCompactWindow: kept 300000 (recommended 400000)")
    expect(result.stdout).toContain(
      '~ env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: kept "90" (recommended "97")',
    )
    expect(await readSettings()).toMatchObject({
      autoCompactWindow: 300000,
      env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "90", KEEP: "me" },
    })
  })

  test("adds the override next to the user's other env variables", async () => {
    await Bun.write(settingsFile(), JSON.stringify({ env: { KEEP: "me" } }))
    expect((await publicCli(CLOUD_ARGS)).code).toBe(0)
    expect((await readSettings()).env).toEqual({
      KEEP: "me",
      CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97",
    })
  })

  test("--undo takes the cloud keys back and leaves an empty file", async () => {
    expect((await publicCli(CLOUD_ARGS)).code).toBe(0)
    const undone = await publicCli(["setup", "claude", "--undo", "--non-interactive"])
    expect(undone.code, undone.stdout + undone.stderr).toBe(0)
    expect(await readSettings()).toEqual({})
  })
})

describe("the compaction default in a local setup", () => {
  const LOCAL = ["setup", "claude", "--non-interactive", "--skip-ctx7"] as const

  test("is written when unset in the user scope, and in the project scope only for --compaction apply", async () => {
    const user = await publicCli(LOCAL)
    expect(user.code).toBe(0)
    expect(user.stdout).toContain("+ autoCompactWindow: added 400000")
    expect(user.stdout).toContain('+ env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: added "97"')
    // Outside a git repository the project scope is the current directory's .claude folder.
    const shared = join(home, ".claude", "settings.json")
    const project = await publicCli([...LOCAL, "--scope", "project"])
    expect(project.code, project.stdout + project.stderr).toBe(0)
    expect(await Bun.file(shared).json()).not.toHaveProperty("autoCompactWindow")
    expect(project.stdout).toContain("~ compaction: recommended autoCompactWindow 400000")
    expect(project.stdout).toContain("--compaction apply|keep")
    const applied = await publicCli([...LOCAL, "--scope", "project", "--compaction", "apply"])
    expect(applied.code, applied.stdout + applied.stderr).toBe(0)
    expect(await Bun.file(shared).json()).toMatchObject(COMPACTION)
  })

  test("--undo removes an unchanged recorded window and override, and the env object it leaves empty", async () => {
    expect((await publicCli(LOCAL)).code).toBe(0)
    const undone = await publicCli(["setup", "claude", "--undo", "--non-interactive"])
    expect(undone.stdout).toContain("- autoCompactWindow: removed 400000")
    expect(undone.stdout).toContain('- env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: removed "97"')
    const left = await readSettings()
    expect(left).not.toHaveProperty("autoCompactWindow")
    expect(left).not.toHaveProperty("env")
  })

  test("--undo keeps a recorded value the user changed, and removes the one still unchanged", async () => {
    expect((await publicCli(LOCAL)).code).toBe(0)
    await Bun.write(
      settingsFile(),
      JSON.stringify({ ...(await readSettings()), autoCompactWindow: 300000 }),
    )
    const undone = await publicCli(["setup", "claude", "--undo", "--non-interactive"])
    expect(undone.stdout).toContain("~ autoCompactWindow: kept 300000 (setup writes 400000)")
    expect(undone.stdout).toContain('- env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: removed "97"')
    expect(await readSettings()).toEqual({ autoCompactWindow: 300000 })
  })

  test("--undo keeps a value the user set before setup, even when it equals the default", async () => {
    await Bun.write(
      settingsFile(),
      JSON.stringify({ autoCompactWindow: 400000, env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97" } }),
    )
    const first = await publicCli(LOCAL)
    expect(first.stdout).toContain("= autoCompactWindow: already 400000")
    const undone = await publicCli(["setup", "claude", "--undo", "--non-interactive"])
    expect(undone.stdout).toContain(
      "~ autoCompactWindow: kept 400000 (setup did not record adding it",
    )
    expect(await readSettings()).toMatchObject(COMPACTION)
  })

  test("--undo --dry-run reports the removal and writes nothing", async () => {
    expect((await publicCli(LOCAL)).code).toBe(0)
    const before = await Bun.file(settingsFile()).text()
    const dry = await publicCli(["setup", "claude", "--undo", "--dry-run", "--non-interactive"])
    expect(dry.stdout).toContain("- autoCompactWindow: removed 400000")
    expect(await Bun.file(settingsFile()).text()).toBe(before)
  })
})

describe("holyagent doctor in a claude.ai cloud session", () => {
  const CLOUD = { CLAUDE_CODE_REMOTE: "true" }

  test("reports incomplete setup with the environment setup script instead of the local fix", async () => {
    const result = await internalCli(["doctor"], CLOUD)
    expect(result.code).toBe(1)
    expect(result.stdout).toContain("FAIL settings: ")
    expect(result.stdout).toContain(
      `add the line \`${SCRIPT}\` as the claude.ai environment's setup script`,
    )
    expect(result.stdout).toContain("takes effect from the next new session")
    expect(result.stdout).not.toContain("run /holyagent:setup, or")
    expect(result.stdout).toContain("FAIL ctx7: ")
  })

  test("passes once the keys the script writes, without plugin entries, and ctx7 are in place", async () => {
    await installPrograms(home)
    expect((await publicCli(CLOUD_ARGS)).code).toBe(0)
    const result = await internalCli(["doctor"], CLOUD)
    expect(result.stdout).toContain("ok   settings: ")
    expect(result.code, result.stdout).toBe(0)
    // A local session requires the plugin entries the cloud run left out.
    const local = await internalCli(["doctor"])
    expect(local.code).toBe(1)
    expect(local.stdout).toContain("enabledPlugins.holyagent@holyagent")
  })

  test("--fix repairs the settings without the plugin entries", async () => {
    await installPrograms(home)
    const result = await internalCli(["doctor", "--fix"], CLOUD)
    expect(result.code, result.stdout).toBe(0)
    expect(await readSettings()).toEqual({ ...BASE, ...COMPACTION })
  })

  test("outside a cloud session the local fix is still named", async () => {
    const result = await internalCli(["doctor"])
    expect(result.stdout).toContain("run /holyagent:setup, or `holyagent doctor --fix`")
    expect(result.stdout).not.toContain(SCRIPT)
  })
})

describe("the cloud command the environment runs", () => {
  test("names the version this build ships, never latest, and runs from the home directory", () => {
    const { version } = require("../../../package.json") as { version: string }
    expect(CLOUD_SETUP_COMMAND).toContain(`holyagent@${version} setup claude --cloud`)
    expect(CLOUD_SETUP_COMMAND).not.toContain("@latest")
    // bunx reads bunfig.toml and .npmrc from the working directory, which may be a checkout.
    expect(CLOUD_SETUP_COMMAND).toMatch(/^\(cd ~ && bunx /)
    expect(CLOUD_SETUP_COMMAND).toEndWith(")")
  })
})

describe("/holyagent:setup --cloud, the plugin's own setup command", () => {
  test("is accepted, implies the cloud settings and writes no plugin entries", async () => {
    const result = await internalCli(["setup", "--cloud", "--skip-ctx7"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readSettings()).toEqual({ ...BASE, ...COMPACTION })
    expect(result.stdout).toContain("~ cloud: marketplace and plugin entries are not written")
  })

  test("without the flag, still writes the plugin entries", async () => {
    const result = await internalCli(["setup", "--skip-ctx7"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readSettings()).toHaveProperty("enabledPlugins", { "holyagent@holyagent": true })
  })

  test("the public bare and Pi setup do not take it", async () => {
    for (const argv of [
      ["setup", "--cloud", "--non-interactive", "--dry-run"],
      ["setup", "pi", "--cloud", "--non-interactive", "--dry-run"],
    ]) {
      const result = await publicCli(argv)
      expect(result.code, argv.join(" ")).not.toBe(0)
      expect(result.stdout + result.stderr).toContain("--cloud")
    }
  })
})
