import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, rm } from "node:fs/promises"
import { dirname, join } from "node:path"

import { setupNotice } from "@holyagent/core/setup/check.ts"
import { PLUGIN_VERSION_FILE } from "@holyagent/core/setup/plugin-copy.ts"
import {
  CLOUD_SETUP_COMMAND,
  CODEX_CLOUD_SETUP_COMMAND,
  cloudSetupLine,
} from "@holyagent/core/setup/settings.ts"
import { Effect } from "effect"

import { Context7ProbeTransport } from "../../core/src/setup/ctx7-anonymous.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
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
              "\u2716 Monthly quota exceeded. Create a free API key at https://context7.com/dashboard for more requests.",
          },
    ),
})

/** The public entry with a terminal attached and no way to read an answer: any prompt dies. */
const publicCli = (
  argv: ReadonlyArray<string>,
  extra: Record<string, string> = {},
  probe?: typeof QUOTA_SPENT,
) => {
  const program = run(
    argv,
    {
      cwd: home,
      env: environment(extra),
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

/** The internal entry, which carries `doctor` for the Claude Code settings. */
const internalCli = (
  argv: ReadonlyArray<string>,
  extra: Record<string, string> = {},
  probe?: typeof QUOTA_SPENT,
) => {
  const program = run(argv, {
    cwd: home,
    env: environment(extra),
    stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
  })
  return Effect.runPromise(
    probe === undefined
      ? program
      : program.pipe(Effect.provideService(Context7ProbeTransport, probe)),
  )
}

const CLOUD_ARGS = ["setup", "claude", "--cloud", "--non-interactive", "--skip-ctx7"] as const
const COMPACTION = { autoCompactWindow: 400000, env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97" } }
/** What the user's own settings hold besides {@link BASE}: a shared file gets only the first. */
const OWN = {
  ...COMPACTION,
  env: { ...COMPACTION.env, CLAUDE_CODE_ENABLE_TOKEN_USAGE_ATTACHMENT: "1" },
}
const BASE = {
  attribution: { commit: "", pr: "", sessionUrl: false },
  agent: "holyagent:holyagent",
  subagentPromptCacheTtl: "1h",
  modelSettings: {
    "claude-opus-5-6": { effortLevel: "medium" },
    "claude-opus-5-5": { effortLevel: "high" },
    "claude-fable-5-2": { effortLevel: "high" },
    "claude-sonnet-5-6": { effortLevel: "xhigh" },
    "claude-sonnet-5-5": { effortLevel: "xhigh" },
  },
}
const SCRIPT = CLOUD_SETUP_COMMAND

describe("holyagent setup claude --cloud", () => {
  test("in an empty HOME writes the keys and the compaction default, no marketplace or plugin entry, and never prompts", async () => {
    const result = await publicCli(CLOUD_ARGS)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    // An exact match: no extraKnownMarketplaces, enabledPlugins or includeGitInstructions.
    expect(await readSettings()).toEqual({ ...BASE, ...OWN })
    expect(result.stdout).toContain(
      "~ cloud: marketplace and plugin entries are not written, because claude.ai installs the plugin",
    )
  })

  test("is chosen by CLAUDE_CODE_REMOTE=true without the flag", async () => {
    const result = await publicCli(["setup", "claude", "--non-interactive", "--skip-ctx7"], {
      CLAUDE_CODE_REMOTE: "true",
    })
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readSettings()).toEqual({ ...BASE, ...OWN })
  })

  test("without it, a local setup writes the plugin entries as well", async () => {
    const result = await publicCli(["setup", "claude", "--non-interactive", "--skip-ctx7"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    const settings = await readSettings()
    expect(settings).toMatchObject({ ...BASE, ...OWN })
    expect(settings).toHaveProperty("enabledPlugins", { "holyagent@holyagent": true })
    expect(settings).toHaveProperty("extraKnownMarketplaces.holyagent")
    expect(result.stdout).not.toContain("~ cloud:")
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
      CLAUDE_CODE_ENABLE_TOKEN_USAGE_ATTACHMENT: "1",
    })
  })
})

const DEV_PLUGIN = {
  extraKnownMarketplaces: {
    holyagent: { source: { source: "github", repo: "davidbasilefilho/holyagent", ref: "dev" } },
  },
  enabledPlugins: { "holyagent@holyagent": true, "holyagent@synced": false },
}

describe("holyagent setup claude --cloud on a release channel", () => {
  // claude.ai syncs the plugin from main, so a session on another channel would run that copy
  // beside the channel's CLI. The channel's own plugin is loaded from its git ref instead.
  test("dev writes the marketplace at ref dev, enables its plugin and switches the synced copy off", async () => {
    const result = await publicCli([...CLOUD_ARGS, "--channel", "dev"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readSettings()).toEqual({ ...BASE, ...OWN, ...DEV_PLUGIN })
    expect(result.stdout).toContain(
      "~ cloud: channel dev: the session loads the plugin from davidbasilefilho/holyagent at dev, and holyagent@synced (the copy claude.ai syncs from main) is switched off",
    )
    expect(result.stdout).toContain("+ extraKnownMarketplaces.holyagent: added")
    expect(result.stdout).toContain("+ enabledPlugins.holyagent@synced: added false")
  })

  // Declared in the settings alone, the plugin arrives after the session's first turn.
  test.skipIf(process.platform === "win32")(
    "dev installs the plugin before the session opens, and never against the person's settings",
    async () => {
      const log = join(home, "claude.log")
      const stub = async (exit: number) => {
        await Bun.write(
          join(home, "bin", "claude"),
          `#!/bin/sh\necho "$*" >> '${log}'\necho "no route to github" >&2\nexit ${exit}\n`,
        )
        await chmod(join(home, "bin", "claude"), 0o755)
      }
      const PATH = `${join(home, "bin")}:${dirname(process.execPath)}:/usr/bin:/bin`
      const setup = () => publicCli([...CLOUD_ARGS, "--channel", "dev"], { PATH })

      await stub(0)
      const result = await setup()
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(await Bun.file(log).text()).toBe(
        "plugin marketplace add davidbasilefilho/holyagent#dev\nplugin install holyagent@holyagent --scope user\n",
      )
      expect(result.stdout).toContain("+ plugin: installed holyagent@holyagent")

      // A failed install is seen, and the session still starts.
      await stub(1)
      const refused = await setup()
      expect(refused.code).toBe(0)
      expect(refused.stdout).toContain(
        "! plugin: claude plugin marketplace add: failed (exit 1): no route to github",
      )

      await rm(log)
      await Bun.write(
        settingsFile(),
        JSON.stringify({ enabledPlugins: { "holyagent@holyagent": false } }),
      )
      expect((await setup()).code).toBe(0)
      expect(await Bun.file(log).exists()).toBe(false)
    },
  )

  test("an exact version pins the release tag of that version", async () => {
    const result = await publicCli([...CLOUD_ARGS, "--channel", "0.5.0"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readSettings()).toMatchObject({
      extraKnownMarketplaces: {
        holyagent: {
          source: { source: "github", repo: "davidbasilefilho/holyagent", ref: "holyagent-0.5.0" },
        },
      },
      enabledPlugins: { "holyagent@holyagent": true, "holyagent@synced": false },
    })
  })

  test("latest keeps today's behavior: no marketplace and no plugin entry, claude.ai syncs the plugin", async () => {
    const result = await publicCli([...CLOUD_ARGS, "--channel", "latest"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readSettings()).toEqual({ ...BASE, ...OWN })
    expect(result.stdout).toContain(
      "~ cloud: marketplace and plugin entries are not written, because claude.ai installs the plugin",
    )
  })

  test("the saved channel decides when the line gives no --channel, as a later run of the script does", async () => {
    expect((await publicCli([...CLOUD_ARGS, "--channel", "dev"])).code).toBe(0)
    await Bun.write(settingsFile(), "{}")
    const again = await publicCli(CLOUD_ARGS)
    expect(again.code, again.stdout + again.stderr).toBe(0)
    expect(await readSettings()).toMatchObject(DEV_PLUGIN)
  })

  test("a value the person set stays, the synced copy they left on included", async () => {
    await Bun.write(
      settingsFile(),
      JSON.stringify({
        extraKnownMarketplaces: { holyagent: { source: { source: "github", repo: "me/fork" } } },
        enabledPlugins: { "holyagent@synced": true, "other@market": true },
      }),
    )
    const result = await publicCli([...CLOUD_ARGS, "--channel", "dev"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain(
      "~ enabledPlugins.holyagent@synced: kept true (recommended false)",
    )
    expect(await readSettings()).toMatchObject({
      extraKnownMarketplaces: { holyagent: { source: { source: "github", repo: "me/fork" } } },
      enabledPlugins: {
        "holyagent@synced": true,
        "other@market": true,
        "holyagent@holyagent": true,
      },
    })
  })

  test("is repeatable and leaves the file alone the second time", async () => {
    expect((await publicCli([...CLOUD_ARGS, "--channel", "dev"])).code).toBe(0)
    const first = await Bun.file(settingsFile()).text()
    const again = await publicCli([...CLOUD_ARGS, "--channel", "dev"])
    expect(again.stdout).toContain("\nno changes\n")
    expect(await Bun.file(settingsFile()).text()).toBe(first)
  })

  test("a changed channel replaces the entries setup wrote, and keeps ones the person edited since", async () => {
    expect((await publicCli([...CLOUD_ARGS, "--channel", "dev"])).code).toBe(0)
    const pinned = await publicCli([...CLOUD_ARGS, "--channel", "0.5.0"])
    expect(pinned.code, pinned.stdout + pinned.stderr).toBe(0)
    expect(pinned.stdout).toContain("~ extraKnownMarketplaces.holyagent: replaced")
    expect(await readSettings()).toHaveProperty(
      "extraKnownMarketplaces.holyagent.source.ref",
      "holyagent-0.5.0",
    )
    const edited = { source: { source: "github", repo: "me/fork", ref: "mine" } }
    await Bun.write(
      settingsFile(),
      JSON.stringify({
        ...(await readSettings()),
        extraKnownMarketplaces: { holyagent: edited },
      }),
    )
    const back = await publicCli([...CLOUD_ARGS, "--channel", "dev"])
    expect(back.stdout).toContain("~ extraKnownMarketplaces.holyagent: kept")
    expect(await readSettings()).toHaveProperty("extraKnownMarketplaces.holyagent", edited)
  })

  test("--dry-run writes nothing and says its preview is the saved channel's", async () => {
    const result = await publicCli([...CLOUD_ARGS, "--channel", "dev", "--dry-run"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await Bun.file(settingsFile()).exists()).toBe(false)
    expect(result.stdout).toContain("~ channel: would save dev")
    expect(result.stdout).toContain("this preview shows the plugin entries of the saved channel")
  })

  test("--undo removes what the run recorded writing and nothing else", async () => {
    // The synced copy was already off before setup, so setup recorded nothing for it.
    await Bun.write(
      settingsFile(),
      JSON.stringify({ enabledPlugins: { "holyagent@synced": false, "other@market": true } }),
    )
    expect((await publicCli([...CLOUD_ARGS, "--channel", "dev"])).code).toBe(0)
    expect(await readSettings()).toMatchObject(DEV_PLUGIN)
    const undone = await publicCli(["setup", "claude", "--undo", "--non-interactive"])
    expect(undone.code, undone.stdout + undone.stderr).toBe(0)
    expect(undone.stdout).toContain("- extraKnownMarketplaces.holyagent: removed")
    expect(undone.stdout).toContain("- enabledPlugins.holyagent@holyagent: removed true")
    expect(await readSettings()).toEqual({
      enabledPlugins: { "holyagent@synced": false, "other@market": true },
    })
  })

  test("--undo takes back every entry on an empty settings file", async () => {
    expect((await publicCli([...CLOUD_ARGS, "--channel", "dev"])).code).toBe(0)
    const undone = await publicCli(["setup", "claude", "--undo", "--non-interactive"])
    expect(undone.stdout).toContain("- enabledPlugins.holyagent@synced: removed false")
    expect(await readSettings()).toEqual({})
  })

  test("the plugin's own /holyagent:setup --cloud writes them too", async () => {
    await Bun.write(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ releaseChannel: "dev" }),
    )
    const result = await internalCli(["setup", "--cloud", "--skip-ctx7"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readSettings()).toMatchObject(DEV_PLUGIN)
  })
})

describe("holyagent doctor in a cloud session on a release channel", () => {
  const CLOUD = { CLAUDE_CODE_REMOTE: "true" }
  const saveChannel = (channel: string) =>
    Bun.write(join(home, ".holyagent", "config.json"), JSON.stringify({ releaseChannel: channel }))

  test("fails for plugin entries the channel's setup line has not written, and --fix writes them", async () => {
    await installPrograms(home)
    expect((await publicCli(CLOUD_ARGS)).code).toBe(0)
    await saveChannel("dev")
    const result = await internalCli(["doctor"], CLOUD)
    expect(result.code, result.stdout).toBe(1)
    expect(result.stdout).toContain("enabledPlugins.holyagent@synced")
    expect(result.stdout).toContain(`add the line \`${cloudSetupLine("claude", "dev")}\``)
    const fixed = await internalCli(["doctor", "--fix"], CLOUD)
    expect(fixed.code, fixed.stdout).toBe(0)
    expect(await readSettings()).toMatchObject(DEV_PLUGIN)
  })

  describe("the plugin check", () => {
    const plugin = async (version: string) => {
      const folder = join(home, "plugin", version)
      await mkdir(join(folder, "scripts"), { recursive: true })
      await Bun.write(join(folder, PLUGIN_VERSION_FILE), `${version}\n`)
      return folder
    }
    const ranOn = async (channel: string, version: string) => {
      await installPrograms(home)
      expect((await publicCli([...CLOUD_ARGS, "--channel", channel])).code).toBe(0)
      await Bun.write(
        join(home, ".holyagent", "cloud-setup.json"),
        JSON.stringify({ at: "2026-12-12T00:00:00.000Z", version, channel, failed: [] }),
      )
    }

    test("fails when the loaded plugin is not the dev channel's release, naming the setup line and the synced copy", async () => {
      await ranOn("dev", "0.5.1-dev.20261212.ab12cd3")
      const result = await internalCli(["doctor"], {
        ...CLOUD,
        CLAUDE_PLUGIN_ROOT: await plugin("0.5.0"),
      })
      expect(result.code, result.stdout).toBe(1)
      expect(result.stdout).toContain(
        "FAIL plugin: this session loaded the HolyAgent plugin 0.5.0, but channel dev runs 0.5.1-dev.20261212.ab12cd3",
      )
      expect(result.stdout).toContain(cloudSetupLine("claude", "dev"))
      expect(result.stdout).toContain("turn off the HolyAgent plugin that claude.ai syncs")
    })

    test("passes when it is, comparing a dev build with its plugin's release", async () => {
      await ranOn("dev", "0.5.1-dev.20261212.ab12cd3")
      const result = await internalCli(["doctor"], {
        ...CLOUD,
        CLAUDE_PLUGIN_ROOT: await plugin("0.5.1"),
      })
      expect(result.code, result.stdout).toBe(0)
      expect(result.stdout).toContain(
        "ok   plugin: the loaded plugin 0.5.1 is the one channel dev runs",
      )
    })

    test("a pinned version fails for any other plugin", async () => {
      await ranOn("0.5.0", "0.5.0")
      const result = await internalCli(["doctor"], {
        ...CLOUD,
        CLAUDE_PLUGIN_ROOT: await plugin("0.5.1"),
      })
      expect(result.code).toBe(1)
      expect(result.stdout).toContain("FAIL plugin: this session loaded the HolyAgent plugin 0.5.1")
    })

    test("has no line on latest, outside a cloud session or with no run on record", async () => {
      await installPrograms(home)
      expect((await publicCli([...CLOUD_ARGS, "--channel", "latest"])).code).toBe(0)
      const folder = await plugin("0.4.0")
      expect(
        (await internalCli(["doctor"], { ...CLOUD, CLAUDE_PLUGIN_ROOT: folder })).stdout,
      ).not.toContain("plugin:")
      await ranOn("dev", "0.5.1-dev.20261212.ab12cd3")
      expect((await internalCli(["doctor"], { CLAUDE_PLUGIN_ROOT: folder })).stdout).not.toContain(
        " plugin:",
      )
      await rm(join(home, ".holyagent", "cloud-setup.json"))
      expect(
        (await internalCli(["doctor"], { ...CLOUD, CLAUDE_PLUGIN_ROOT: folder })).stdout,
      ).not.toContain(" plugin:")
    })
  })
})

describe("a failed step in a cloud setup run", () => {
  // The claude.ai environment's setup script stops the session from starting when it exits
  // non-zero, so a cloud run reports the failure and leaves the exit code to a step that cannot be
  // repaired later; `holyagent doctor` keeps failing for what is missing.
  const QUOTA_LINE =
    "! ctx7: anonymous ctx7 library lookup failed: the public usage quota was exceeded"
  const CLOUD_NOTE = "~ cloud: a failed step above does not fail this run (exit 0)"

  test.each([
    ["with --cloud", publicCli, ["setup", "claude", "--cloud", "--non-interactive"], {}],
    [
      "in a claude.ai cloud session without the flag",
      publicCli,
      ["setup", "claude", "--non-interactive"],
      { CLAUDE_CODE_REMOTE: "true" },
    ],
    ["for the plugin's own setup --cloud", internalCli, ["setup", "--cloud"], {}],
  ] as const)(
    "exits 0 with the ! line and every settings key written when the ctx7 check fails, %s",
    async (_name, cli, argv, extra) => {
      await installPrograms(home)
      const result = await cli(argv, extra, QUOTA_SPENT)
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(result.stdout).toContain(QUOTA_LINE)
      expect(result.stdout).toContain(CLOUD_NOTE)
      expect(await readSettings()).toEqual({ ...BASE, ...OWN })
    },
  )

  test("a step other than ctx7 that fails is tolerated too, while doctor still fails for it", async () => {
    await Bun.write(settingsFile(), "[1]")
    const result = await publicCli(CLOUD_ARGS)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain("! user settings: ")
    expect(await Bun.file(settingsFile()).text()).toBe("[1]")
    const doctor = await internalCli(["doctor"], { CLAUDE_CODE_REMOTE: "true" })
    expect(doctor.code).toBe(1)
    expect(doctor.stdout).toContain("FAIL settings: ")
  })

  test("--undo and --dry-run in a cloud session report a failure with exit 1 and no cloud note, as outside one", async () => {
    await Bun.write(settingsFile(), "[1]")
    for (const mode of [["--undo"], ["--dry-run"], ["--undo", "--dry-run"]]) {
      for (const extra of [{ CLAUDE_CODE_REMOTE: "true" }, {}]) {
        const result = await publicCli(
          ["setup", "claude", "--non-interactive", "--skip-ctx7", ...mode, "--cloud"],
          extra,
        )
        expect({ mode, extra, code: result.code }).toEqual({ mode, extra, code: 1 })
        expect(result.stdout).toContain("! user settings: ")
        expect(result.stdout).not.toContain(CLOUD_NOTE)
      }
    }
    expect(await Bun.file(settingsFile()).text()).toBe("[1]")
  })

  test("a run from inside a session (CLAUDECODE=1) reports a failure with exit 1 and no cloud note", async () => {
    await Bun.write(settingsFile(), "[1]")
    const result = await publicCli(["setup", "claude", "--non-interactive", "--skip-ctx7"], {
      CLAUDE_CODE_REMOTE: "true",
      CLAUDECODE: "1",
    })
    expect(result.code, result.stdout + result.stderr).toBe(1)
    expect(result.stdout).not.toContain(CLOUD_NOTE)
  })

  test("without --cloud, outside a cloud session, the same failure exits 1", async () => {
    await installPrograms(home)
    const result = await publicCli(["setup", "claude", "--non-interactive"], {}, QUOTA_SPENT)
    expect(result.code).toBe(1)
    expect(result.stdout).toContain(QUOTA_LINE)
    expect(result.stdout).not.toContain(CLOUD_NOTE)
    await Bun.write(settingsFile(), "[1]")
    expect((await publicCli(["setup", "claude", "--non-interactive", "--skip-ctx7"])).code).toBe(1)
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
    // What the agent sees of its context is each person's choice, never the project's.
    expect(await Bun.file(shared).text()).not.toContain("TOKEN_USAGE")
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
    expect(await readSettings()).toEqual({ ...BASE, ...OWN })
  })
})

describe("the cloud command the environment runs", () => {
  test("runs latest by default, from the home directory, and names no version a release could outdate", () => {
    expect(CLOUD_SETUP_COMMAND).toBe(
      "(cd ~ && bunx --bun holyagent@latest setup claude --cloud --non-interactive) || true",
    )
    expect(CLOUD_SETUP_COMMAND).not.toMatch(/holyagent@\d/)
    // bunx reads bunfig.toml and .npmrc from the working directory, which may be a checkout.
    expect(CLOUD_SETUP_COMMAND).toMatch(/^\(cd ~ && bunx /)
    // A failed run must not stop the session from starting: the notice reports it instead.
    expect(CLOUD_SETUP_COMMAND).toEndWith(") || true")
  })

  test("follows each channel the person can choose, and states the answer as --channel", () => {
    for (const channel of ["latest", "dev", "0.5.0", "0.5.1-dev.20261212.ab12cd3"]) {
      expect(cloudSetupLine("claude", channel)).toBe(
        `(cd ~ && bunx --bun holyagent@${channel} setup claude --cloud --non-interactive --channel ${channel}) || true`,
      )
      expect(cloudSetupLine("codex", channel)).toBe(
        `(cd ~ && bunx --bun holyagent@${channel} setup codex --cloud --non-interactive --channel ${channel})`,
      )
    }
    expect(CODEX_CLOUD_SETUP_COMMAND).toBe(
      "(cd ~ && bunx --bun holyagent@latest setup codex --cloud --non-interactive)",
    )
  })

  test("carries the other saved answers inside the subshell, before the closing parenthesis", () => {
    expect(cloudSetupLine("claude", "dev", "--telemetry true --telemetry-autosync false")).toBe(
      "(cd ~ && bunx --bun holyagent@dev setup claude --cloud --non-interactive --channel dev --telemetry true --telemetry-autosync false) || true",
    )
    expect(cloudSetupLine("claude", undefined, "--telemetry false")).toBe(
      "(cd ~ && bunx --bun holyagent@latest setup claude --cloud --non-interactive --telemetry false) || true",
    )
  })

  test("the setup notice and doctor in a cloud session print the line of the saved channel", async () => {
    const CLOUD = { CLAUDE_CODE_REMOTE: "true" }
    const saved = async (value: string | undefined) => {
      await mkdir(join(home, ".holyagent"), { recursive: true })
      await Bun.write(
        join(home, ".holyagent", "config.json"),
        JSON.stringify(value === undefined ? {} : { releaseChannel: value }),
      )
    }
    for (const channel of [undefined, "latest", "dev", "0.5.0"]) {
      await saved(channel)
      const line = cloudSetupLine("claude", channel)
      const notice = await Effect.runPromise(setupNotice(environment(CLOUD), home))
      expect({ channel, text: notice }).toEqual({ channel, text: expect.stringContaining(line) })
      const doctor = await internalCli(["doctor"], CLOUD)
      expect({ channel, text: doctor.stdout }).toEqual({
        channel,
        text: expect.stringContaining(line),
      })
    }
    // A saved value that is no channel is not trusted: the default line stands.
    await saved("^0.5.0")
    expect(await Effect.runPromise(setupNotice(environment(CLOUD), home))).toContain(
      CLOUD_SETUP_COMMAND,
    )
  })
})

test("the public bare and Pi setup do not take --cloud", async () => {
  for (const argv of [
    ["setup", "--cloud", "--non-interactive", "--dry-run"],
    ["setup", "pi", "--cloud", "--non-interactive", "--dry-run"],
  ]) {
    const result = await publicCli(argv)
    expect(result.code, argv.join(" ")).not.toBe(0)
    expect(result.stdout + result.stderr).toContain("--cloud")
  }
})
