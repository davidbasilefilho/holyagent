import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { chmod, mkdir, readdir, rm, writeFile } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { setupNotice } from "@holyagent/core/setup/check.ts"
import { PLUGIN_VERSION_FILE } from "@holyagent/core/setup/plugin-copy.ts"
import { recordCompactionAnswer, recordGitAnswer } from "@holyagent/core/setup/record.ts"
import { CLOUD_SETUP_COMMAND, cloudSetupLine } from "@holyagent/core/setup/settings.ts"
import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { CONTEXT_BUDGET, SESSION_REMINDER } from "../src/cli/sessioncontext.ts"
import {
  answerTelemetry,
  completeSetup,
  installPrograms,
  scratch,
  writeCloudRun,
  writeCompleteSettings,
} from "./setup-fixture.ts"

let home: string
let project: string
let removeAll: () => Promise<void>

beforeEach(async () => {
  const homeDir = await scratch("holyagent-notice-home-")
  const projectDir = await scratch("holyagent-notice-project-")
  home = homeDir.directory
  project = projectDir.directory
  removeAll = async () => {
    await homeDir.remove()
    await projectDir.remove()
  }
})
afterEach(() => removeAll())

/** An environment whose search path holds nothing, so only the home's Bun bin directory counts. */
const env = (extra: Record<string, string> = {}) => ({ HOME: home, PATH: project, ...extra })

// Sorted: a recursive listing comes in no fixed order, and the tests compare two of them.
const files = async (directory: string) =>
  (await readdir(directory, { recursive: true })).toSorted()

describe("the setup check of the SessionStart hook", () => {
  test("tells the root in one line to load the setup skill before the user's task when ctx7 and the keys are missing", async () => {
    const notice = await Effect.runPromise(setupNotice(env()))
    expect(notice).toContain("holyagent:setup skill before the user's task")
    expect(notice).toContain("(missing ctx7, user settings keys)")
    expect(notice).not.toContain("includeGitInstructions")
    expect(notice).not.toContain("\n")
  })

  test("names only what is missing", async () => {
    await installPrograms(home)
    expect(await Effect.runPromise(setupNotice(env()))).toContain("(missing user settings keys)")
    await writeCompleteSettings(join(home, ".claude"))
    expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
  })

  test("a missing root agent counts like any other missing key, a value the user set does not, and the project settings can hold it", async () => {
    await installPrograms(home)
    const file = await writeCompleteSettings(join(home, ".claude"))
    const { agent: _agent, ...rest } = (await Bun.file(file).json()) as Record<string, unknown>
    await writeFile(file, JSON.stringify(rest))
    const notice = await Effect.runPromise(setupNotice(env()))
    expect(notice).toContain("(missing user settings keys)")
    expect(notice).toContain("holyagent:setup skill before the user's task")
    // The same in a cloud session, which names the environment's setup script.
    expect(await Effect.runPromise(setupNotice(env({ CLAUDE_CODE_REMOTE: "true" })))).toContain(
      "(missing user settings keys)",
    )
    // The project settings of the session folder hold it, as they hold the other keys.
    await mkdir(join(project, ".claude"), { recursive: true })
    await writeFile(join(project, ".claude", "settings.json"), JSON.stringify({ agent: "x" }))
    expect(await Effect.runPromise(setupNotice(env(), project))).toBeUndefined()
    await Bun.write(join(project, ".claude", "settings.json"), "{}")
    // An agent of the user's own is no gap, whatever its value.
    for (const agent of ["my-agent", "holyagent"]) {
      await writeFile(file, JSON.stringify({ ...rest, agent }))
      expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
    }
  })

  describe("Claude Code's git instructions, which stay in force by default", () => {
    const userFile = () => join(home, ".claude", "settings.json")

    test("an unset includeGitInstructions with no recorded answer is not a gap", async () => {
      await installPrograms(home)
      const file = await writeCompleteSettings(join(home, ".claude"))
      expect(await Bun.file(file).json()).not.toHaveProperty("includeGitInstructions")
      expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
    })

    test("a recorded answer or any value of the key changes nothing", async () => {
      await installPrograms(home)
      await writeCompleteSettings(join(home, ".claude"))
      await Effect.runPromise(recordGitAnswer(env(), userFile(), "keep"))
      expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
      for (const value of [true, false, "off"]) {
        await writeFile(
          userFile(),
          JSON.stringify({ ...(await Bun.file(userFile()).json()), includeGitInstructions: value }),
        )
        expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
      }
    })

    test("the project settings of the session folder are no gap either", async () => {
      await installPrograms(home)
      await writeCompleteSettings(join(home, ".claude"))
      await writeCompleteSettings(join(project, ".claude"))
      expect(await Effect.runPromise(setupNotice(env(), project))).toBeUndefined()
    })

    test("a record that cannot be read is not reported", async () => {
      await installPrograms(home)
      await writeCompleteSettings(join(home, ".claude"))
      await mkdir(join(home, ".claude", "holyagent"), { recursive: true })
      await writeFile(join(home, ".claude", "holyagent", "setup-records.json"), "[1]")
      expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
    })
  })

  test("a missing key of the user settings is enough", async () => {
    await installPrograms(home)
    await mkdir(join(home, ".claude"), { recursive: true })
    await writeFile(join(home, ".claude", "settings.json"), '{"includeGitInstructions":false}')
    expect(await Effect.runPromise(setupNotice(env()))).toContain("(missing user settings keys)")
  })

  test("says nothing when everything is in place", async () => {
    await completeSetup(home)
    expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
  })

  describe("with the session folder", () => {
    const settingsAt = (folder: string, name: string) => join(folder, ".claude", name)

    test("stops once the project settings of the folder hold the keys", async () => {
      await installPrograms(home)
      expect(await Effect.runPromise(setupNotice(env(), project))).toContain("user settings keys")
      await writeCompleteSettings(join(project, ".claude"))
      expect(await Effect.runPromise(setupNotice(env(), project))).toBeUndefined()
      // Without the folder, only the user settings count, as before.
      expect(await Effect.runPromise(setupNotice(env()))).toContain("user settings keys")
    })

    test("stops once the local settings hold the keys, found from a folder below the repository", async () => {
      await installPrograms(home)
      await mkdir(join(project, ".git"), { recursive: true })
      const below = join(project, "packages", "app")
      await mkdir(below, { recursive: true })
      await writeCompleteSettings(join(project, ".claude"))
      await Bun.write(
        settingsAt(project, "settings.local.json"),
        await Bun.file(settingsAt(project, "settings.json")).text(),
      )
      await Bun.write(settingsAt(project, "settings.json"), "{}")
      expect(await Effect.runPromise(setupNotice(env(), below))).toBeUndefined()
    })

    test("still reports a key that no settings file holds", async () => {
      await installPrograms(home)
      await mkdir(join(project, ".claude"), { recursive: true })
      await writeFile(settingsAt(project, "settings.json"), '{"includeGitInstructions":false}')
      expect(await Effect.runPromise(setupNotice(env(), project))).toContain("user settings keys")
    })

    test("a project file that is not a JSON object hides nothing", async () => {
      await installPrograms(home)
      await mkdir(join(project, ".claude"), { recursive: true })
      await writeFile(settingsAt(project, "settings.json"), "[1]")
      expect(await Effect.runPromise(setupNotice(env(), project))).toContain("user settings keys")
    })
  })

  describe("in a claude.ai cloud session", () => {
    const cloud = (extra: Record<string, string> = {}) =>
      env({ CLAUDE_CODE_REMOTE: "true", ...extra })
    const SCRIPT = CLOUD_SETUP_COMMAND

    test("reports incomplete setup and names the environment setup script, effective from the next new session", async () => {
      const notice = await Effect.runPromise(setupNotice(cloud()))
      expect(notice).toContain("setup is incomplete (missing ctx7, user settings keys)")
      expect(notice).toContain(
        `add the line \`${SCRIPT}\` as the claude.ai environment's setup script`,
      )
      expect(notice).toContain("takes effect from the next new session")
      expect(notice).toContain("holyagent:setup skill before the user's task")
      expect(notice).not.toContain("\n")
    })

    test("needs no marketplace or plugin entry, and stops once the settings the script writes are there", async () => {
      await installPrograms(home)
      const file = await writeCompleteSettings(join(home, ".claude"), { cloud: true })
      const settings = (await Bun.file(file).json()) as Record<string, unknown>
      expect(settings).not.toHaveProperty("enabledPlugins")
      expect(settings).not.toHaveProperty("extraKnownMarketplaces")
      expect(await Effect.runPromise(setupNotice(cloud()))).toBeUndefined()
      // A local session still requires the plugin entries.
      expect(await Effect.runPromise(setupNotice(env()))).toContain("user settings keys")
    })

    test("still reports a missing compaction default", async () => {
      await installPrograms(home)
      const file = await writeCompleteSettings(join(home, ".claude"), { cloud: true })
      const { autoCompactWindow: _window, ...rest } = (await Bun.file(file).json()) as Record<
        string,
        unknown
      >
      await writeFile(file, JSON.stringify(rest))
      expect(await Effect.runPromise(setupNotice(cloud()))).toContain("user settings keys")
    })

    describe("the default compaction window", () => {
      const userFile = () => join(home, ".claude", "settings.json")
      const DEFAULT_LINE = "compacts at the model's default window"
      /** The complete cloud settings with the top-level window taken out, plus `extra` keys. */
      const withoutWindow = async (extra: Record<string, unknown> = {}) => {
        await installPrograms(home)
        const file = await writeCompleteSettings(join(home, ".claude"), { cloud: true })
        const { autoCompactWindow: _window, ...rest } = (await Bun.file(file).json()) as Record<
          string,
          unknown
        >
        await writeFile(file, JSON.stringify({ ...rest, ...extra }))
      }

      test("with no window set, one line says so and names the environment setup script as the fix", async () => {
        await withoutWindow()
        const notice = await Effect.runPromise(setupNotice(cloud()))
        expect(notice).toContain("holyagent: no compaction window is set")
        expect(notice).toContain(DEFAULT_LINE)
        expect(notice).toContain(
          "running holyagent setup in the claude.ai environment's setup script fixes it from the next new session",
        )
        expect(notice).not.toContain("\n")
      })

      test("stands alone when only the window is unset, not joined to an incomplete setup", async () => {
        await withoutWindow()
        await Effect.runPromise(recordCompactionAnswer(cloud(), userFile(), "keep"))
        const notice = await Effect.runPromise(setupNotice(cloud()))
        expect(notice).toStartWith("holyagent: no compaction window is set")
        expect(notice).not.toContain("setup is incomplete")
      })

      test("is silent with the window set at the top level, as before", async () => {
        await installPrograms(home)
        await writeCompleteSettings(join(home, ".claude"), { cloud: true })
        expect(await Effect.runPromise(setupNotice(cloud()))).toBeUndefined()
      })

      const SETS: ReadonlyArray<readonly [string, () => Promise<void>, Record<string, string>]> = [
        [
          "a per-model autoCompactWindow",
          () =>
            withoutWindow({
              modelSettings: { "claude-opus-5-5": { autoCompactWindow: 300000 } },
            }),
          {},
        ],
        [
          "CLAUDE_CODE_AUTO_COMPACT_WINDOW in the settings env",
          () => withoutWindow({ env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: "300000" } }),
          {},
        ],
        [
          "CLAUDE_CODE_AUTO_COMPACT_WINDOW in the process environment",
          () => withoutWindow(),
          { CLAUDE_CODE_AUTO_COMPACT_WINDOW: "300000" },
        ],
      ]
      test.each(SETS)(
        "adds no default-window line when %s sets one",
        async (_name, prepare, extra) => {
          await prepare()
          const notice = await Effect.runPromise(setupNotice(cloud(extra)))
          expect(notice ?? "").not.toContain(DEFAULT_LINE)
        },
      )

      test("a window in the project settings of the session folder counts", async () => {
        await withoutWindow()
        await mkdir(join(project, ".claude"), { recursive: true })
        await writeFile(
          join(project, ".claude", "settings.json"),
          JSON.stringify({ autoCompactWindow: 400000 }),
        )
        expect(await Effect.runPromise(setupNotice(cloud(), project))).toBeUndefined()
        // Without the folder only the user settings count.
        expect(await Effect.runPromise(setupNotice(cloud()))).toContain(DEFAULT_LINE)
      })

      test("is a cloud line: a local session with no window gets the incomplete setup line alone", async () => {
        await installPrograms(home)
        await mkdir(join(home, ".claude"), { recursive: true })
        await writeFile(userFile(), "{}")
        const notice = await Effect.runPromise(setupNotice(env()))
        expect(notice).toContain("setup is incomplete")
        expect(notice).not.toContain(DEFAULT_LINE)
      })

      test("says nothing when the user settings cannot be read", async () => {
        await installPrograms(home)
        await mkdir(join(home, ".claude"), { recursive: true })
        await writeFile(userFile(), "[1]")
        expect(await Effect.runPromise(setupNotice(cloud()))).toBeUndefined()
      })
    })
  })

  test("leaves a settings file that is not a JSON object to setup, which reports it", async () => {
    await installPrograms(home)
    await mkdir(join(home, ".claude"), { recursive: true })
    await writeFile(join(home, ".claude", "settings.json"), "[1]")
    expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
  })

  test("writes nothing and, with no requirements in its type, can spawn nothing", async () => {
    const before = [...(await files(home)), ...(await files(project))]
    // runPromise accepts only an effect that needs no service, so no Shell can be in the type.
    await Effect.runPromise(setupNotice(env()))
    expect([...(await files(home)), ...(await files(project))]).toEqual(before)
  })
})

describe("hook session-start with the setup check", () => {
  // State lookup requires Git. Keep the rest of the test PATH isolated from installed programs.
  const git = Bun.which("git")
  if (git === null) throw new Error("Git is required by the state lookup fixture")
  const stateEnv = (extra: Record<string, string> = {}) => ({
    ...env(extra),
    PATH: [project, dirname(git)].join(delimiter),
  })
  const sessionStart = (extra: Record<string, string>, agent = "holyagent", directory = project) =>
    Effect.runPromise(
      run(["hook", "session-start"], {
        cwd: directory,
        env: stateEnv(extra),
        stdin: Effect.succeed(
          JSON.stringify({ hook_event_name: "SessionStart", source: "startup", agent_type: agent }),
        ),
      }),
    )
  const context = (stdout: string) =>
    (JSON.parse(stdout) as { hookSpecificOutput: { additionalContext: string } }).hookSpecificOutput
      .additionalContext

  test("adds exactly one line naming the setup skill when the root has nothing else to say", async () => {
    await answerTelemetry(home)
    const result = await sessionStart({})
    expect(result.code).toBe(0)
    const text = context(result.stdout)
    expect(text.split("\n")).toHaveLength(1)
    expect(text).toContain("setup is incomplete")
    expect(text).toContain("holyagent:setup skill before the user's task")
  })

  test("prints nothing when everything is in place", async () => {
    await completeSetup(home)
    expect(await sessionStart({})).toEqual({ stdout: "", stderr: "", code: 0 })
  })

  test("stays silent when only includeGitInstructions is unset and unanswered", async () => {
    await completeSetup(home)
    const file = join(home, ".claude", "settings.json")
    expect(await Bun.file(file).json()).not.toHaveProperty("includeGitInstructions")
    expect(await sessionStart({})).toEqual({ stdout: "", stderr: "", code: 0 })
  })

  describe("the telemetry line", () => {
    /** A setup that is complete in everything but the person's answer about telemetry. */
    const unanswered = async (cloud = false) => {
      await installPrograms(home)
      await writeCompleteSettings(join(home, ".claude"), { cloud })
      if (cloud) await writeCloudRun(home)
    }

    test("is one short line that names only the open question and the setup skill, and is gone once it is answered, whatever the answer is", async () => {
      await unanswered()
      const result = await sessionStart({})
      expect(result.code).toBe(0)
      const text = context(result.stdout)
      expect(text.split("\n")).toHaveLength(1)
      expect(text).toContain("setup has open questions (telemetry)")
      expect(text).toContain("Load the holyagent:setup skill before the user's task")
      expect(text).not.toContain("setup is incomplete")
      expect(text).not.toContain("release channel")
      expect(text).not.toContain("environment's setup script")
      for (const answer of [true, false]) {
        await answerTelemetry(home, answer)
        expect(await sessionStart({})).toEqual({ stdout: "", stderr: "", code: 0 })
      }
    })

    test("any telemetry choice in the user config counts, one given for an integration too, and a config that holds none still asks", async () => {
      await unanswered()
      await mkdir(join(home, ".holyagent"), { recursive: true })
      const config = join(home, ".holyagent", "config.json")
      await writeFile(config, JSON.stringify({ machineName: "x", telemetry: { machineName: "a" } }))
      expect(context((await sessionStart({})).stdout)).toContain("open questions (telemetry)")
      for (const answer of [
        { telemetry: { autosync: true } },
        { telemetry: { autosync: false } },
        { claude: { telemetry: { enable: false } } },
        { claude: { telemetry: { autosync: true } } },
      ]) {
        await writeFile(config, JSON.stringify(answer))
        expect(await sessionStart({}), JSON.stringify(answer)).toEqual({
          stdout: "",
          stderr: "",
          code: 0,
        })
      }
    })

    test("a remote set with `telemetry remote` is a choice too: a person who set one and never wrote telemetry.enable is not asked again", async () => {
      await unanswered()
      expect(context((await sessionStart({})).stdout)).toContain("open questions (telemetry)")
      // The hostspire case: the remote was set by the command, and no other telemetry key exists.
      const set = await Effect.runPromise(
        run(["telemetry", "remote", "https://example.com/me/holyagent-telemetry.git"], {
          cwd: project,
          env: stateEnv({}),
          stdin: Effect.succeed(""),
        }),
      )
      expect(set.code, set.stdout + set.stderr).toBe(0)
      expect(existsSync(join(home, ".holyagent", "config.json"))).toBe(false)
      expect(await sessionStart({})).toEqual({ stdout: "", stderr: "", code: 0 })
    })

    test("the hook finds the question in-process: it runs no gh, whatever is installed", async () => {
      await unanswered()
      const bin = join(home, "stub-bin")
      await mkdir(bin, { recursive: true })
      const log = join(home, "gh.log")
      await writeFile(join(bin, "gh"), `#!/bin/sh\necho "$*" >> '${log}'\nexit 0\n`)
      await chmod(join(bin, "gh"), 0o755)
      const text = context((await sessionStart({ PATH: bin })).stdout)
      expect(text).toContain("open questions (telemetry)")
      expect(existsSync(log)).toBe(false)
    })

    test("HOLYAGENT_TELEMETRY=off is a choice, and with the Claude Code integration off the hook says only that", async () => {
      await unanswered()
      expect(await sessionStart({ HOLYAGENT_TELEMETRY: "off" })).toEqual({
        stdout: "",
        stderr: "",
        code: 0,
      })
      await mkdir(join(home, ".holyagent"), { recursive: true })
      await writeFile(
        join(home, ".holyagent", "config.json"),
        JSON.stringify({ claude: { enable: false } }),
      )
      const text = context((await sessionStart({})).stdout)
      expect(text).toContain("claude.enable true")
      expect(text).not.toContain("telemetry is not chosen yet")
    })

    test("a registration of the background sync job that failed adds one line, until it works or the sync is off", async () => {
      await unanswered()
      const config = join(home, ".holyagent", "config.json")
      await mkdir(join(home, ".holyagent", "telemetry"), { recursive: true })
      await writeFile(config, JSON.stringify({ telemetry: { enable: true, autosync: true } }))
      await writeFile(
        join(home, ".holyagent", "telemetry", "schedule-failed"),
        "crontab: permission denied\n",
      )
      const text = context((await sessionStart({})).stdout)
      expect(text.split("\n")).toHaveLength(1)
      expect(text).toContain("the background telemetry sync job could not be registered")
      expect(text).toContain("crontab: permission denied")
      await writeFile(config, JSON.stringify({ telemetry: { enable: true, autosync: false } }))
      expect(await sessionStart({})).toEqual({ stdout: "", stderr: "", code: 0 })
      await writeFile(config, JSON.stringify({ telemetry: { enable: true, autosync: true } }))
      await rm(join(home, ".holyagent", "telemetry", "schedule-failed"))
      expect(await sessionStart({})).toEqual({ stdout: "", stderr: "", code: 0 })
    })

    test("a file the background sync job refused adds one line that says so, until the job takes it away", async () => {
      await unanswered()
      const config = join(home, ".holyagent", "config.json")
      await mkdir(join(home, ".holyagent", "telemetry"), { recursive: true })
      await writeFile(config, JSON.stringify({ telemetry: { enable: true, autosync: true } }))
      await writeFile(
        join(home, ".holyagent", "telemetry", "schedule-failed"),
        "launcher refused: the saved CLI (writable by its group)\n",
      )
      const text = context((await sessionStart({})).stdout)
      expect(text.split("\n")).toHaveLength(1)
      expect(text).toContain("the background telemetry sync job refused something")
      expect(text).toContain("the saved CLI (writable by its group)")
      expect(text).not.toContain("could not be registered")
      await rm(join(home, ".holyagent", "telemetry", "schedule-failed"))
      expect(await sessionStart({})).toEqual({ stdout: "", stderr: "", code: 0 })
    })

    test("joins the setup line, one line naming everything open, when both are due", async () => {
      const text = context((await sessionStart({})).stdout)
      expect(text.split("\n")).toHaveLength(1)
      expect(text).toContain("setup is incomplete (missing ctx7, user settings keys)")
      expect(text).toContain("Questions open: telemetry, conversation history.")
    })

    test("in a cloud session the release channel joins the one line, and a script line that carries the answers ends both", async () => {
      await unanswered(true)
      const text = context((await sessionStart({ CLAUDE_CODE_REMOTE: "true" })).stdout)
      expect(text.split("\n")).toHaveLength(1)
      expect(text).toContain("setup has open questions (telemetry, release channel)")
      expect(text).toContain("Load the holyagent:setup skill before the user's task")
      // A local session is never asked the channel.
      expect(context((await sessionStart({})).stdout)).not.toContain("release channel")
      // The script line, with the flags the skill saved on it, runs in a fresh container.
      const script = await Effect.runPromise(
        run(
          [
            "setup",
            "claude",
            "--cloud",
            "--non-interactive",
            "--skip-ctx7",
            "--channel",
            "latest",
            "--telemetry",
            "false",
          ],
          {
            cwd: project,
            env: stateEnv({ CLAUDE_CODE_REMOTE: "true" }),
            terminal: { stdin: false, stdout: false },
            stdin: Effect.die("the script line reads no input"),
          },
          "public",
        ),
      )
      expect(script.code, script.stdout + script.stderr).toBe(0)
      expect(await sessionStart({ CLAUDE_CODE_REMOTE: "true" })).toEqual({
        stdout: "",
        stderr: "",
        code: 0,
      })
    })
  })

  test("never names includeGitInstructions in the setup line", async () => {
    const result = await sessionStart({})
    expect(context(result.stdout)).not.toContain("includeGitInstructions")
  })

  test("recognizes the isolated ctx7 install with no PATH changes or startup probe", async () => {
    const overlay = join(home, "holyagent user root")
    await answerTelemetry(overlay)
    const bin = join(overlay, ".holyagent", "tools", "ctx7", "bin")
    const launcher = join(bin, process.platform === "win32" ? "ctx7.cmd" : "ctx7")
    await writeCompleteSettings(join(home, ".claude"))
    expect(context((await sessionStart({ HOLYAGENT_HOME: overlay })).stdout)).toContain("ctx7")
    await mkdir(bin, { recursive: true })
    await writeFile(launcher, "fixture: never execute setup checks at startup\n", { mode: 0o700 })
    expect(await sessionStart({ HOLYAGENT_HOME: overlay })).toEqual({
      stdout: "",
      stderr: "",
      code: 0,
    })
  })

  describe("the cloud setup run line", () => {
    // The environment's script ends in `|| true`, so a run that failed or never ran would go
    // unseen without this line.
    const CLOUD = { CLAUDE_CODE_REMOTE: "true" }
    /** Setup is complete in a cloud container: the keys, ctx7 and the telemetry answer. */
    const complete = async () => {
      await installPrograms(home)
      await writeCompleteSettings(join(home, ".claude"), { cloud: true })
      await answerTelemetry(home, true, { releaseChannel: "latest" })
    }
    const said = async (extra: Record<string, string> = CLOUD) =>
      context((await sessionStart(extra)).stdout)

    test("reports a failed run with its failed steps and loads the setup skill", async () => {
      await complete()
      await writeCloudRun(home, {
        version: "0.5.3",
        failed: [
          "! ctx7: anonymous ctx7 library lookup failed: the public usage quota was exceeded",
        ],
      })
      const text = await said()
      expect(text.split("\n")).toHaveLength(1)
      expect(text).toContain("the environment's cloud setup run (release 0.5.3) failed")
      expect(text).toContain("! ctx7: anonymous ctx7 library lookup failed")
      expect(text).toContain("start a new session")
      expect(text).toContain("Load the holyagent:setup skill before the user's task")
    })

    test("adds nothing for a clean run that has a channel", async () => {
      await complete()
      await writeCloudRun(home, { channel: "dev" })
      expect(await sessionStart(CLOUD)).toEqual({ stdout: "", stderr: "", code: 0 })
    })

    test("reports a missing run, naming the line of the saved channel, when setup is otherwise complete", async () => {
      await complete()
      // The channel's own plugin entries are part of the keys, so the settings hold them too.
      await writeCompleteSettings(join(home, ".claude"), { cloud: true, channel: "0.5.0" })
      await Bun.write(
        join(home, ".holyagent", "config.json"),
        JSON.stringify({ telemetry: { enable: true }, releaseChannel: "0.5.0" }),
      )
      const text = await said()
      expect(text).toContain("no record that the environment's setup script ran")
      expect(text).toContain(cloudSetupLine("claude", "0.5.0"))
    })

    describe("the plugin the session loaded, on a channel that has one of its own", () => {
      const DEV_RUN = "0.5.1-dev.20261212.ab12cd3"
      /** A plugin folder of Claude Code's cache, as the hook's CLAUDE_PLUGIN_ROOT names it. */
      const pluginFolder = async (version: string) => {
        const folder = join(home, "plugin", version)
        await mkdir(join(folder, "scripts"), { recursive: true })
        await writeFile(join(folder, PLUGIN_VERSION_FILE), `${version}\n`)
        return folder
      }
      /** A cloud container that ran the dev channel's setup line: its settings, run and channel. */
      const onDev = async (channel = "dev", version = DEV_RUN) => {
        await installPrograms(home)
        await writeCompleteSettings(join(home, ".claude"), { cloud: true, channel })
        await answerTelemetry(home, true, { releaseChannel: channel })
        await writeCloudRun(home, { channel, version })
      }

      test("says which plugin loaded and names the channel's setup line and the synced copy when they differ", async () => {
        await onDev()
        const text = context(
          (await sessionStart({ ...CLOUD, CLAUDE_PLUGIN_ROOT: await pluginFolder("0.5.0") }))
            .stdout,
        )
        expect(text.split("\n")).toHaveLength(1)
        expect(text).toContain(`loaded the HolyAgent plugin 0.5.0, but channel dev runs ${DEV_RUN}`)
        expect(text).toContain(cloudSetupLine("claude", "dev"))
        expect(text).toContain("turn off the HolyAgent plugin that claude.ai syncs")
      })

      test("an exact version's plugin is compared the same way", async () => {
        await onDev("0.5.0", "0.5.0")
        const text = context(
          (await sessionStart({ ...CLOUD, CLAUDE_PLUGIN_ROOT: await pluginFolder("0.5.1") }))
            .stdout,
        )
        expect(text).toContain("loaded the HolyAgent plugin 0.5.1, but channel 0.5.0 runs 0.5.0")
        expect(text).toContain(cloudSetupLine("claude", "0.5.0"))
      })

      test("says nothing when the loaded plugin is the channel's release, a dev build included", async () => {
        await onDev()
        expect(
          await sessionStart({ ...CLOUD, CLAUDE_PLUGIN_ROOT: await pluginFolder("0.5.1") }),
        ).toEqual({ stdout: "", stderr: "", code: 0 })
      })

      test("says nothing on latest, which the synced plugin follows, or when no plugin folder is named", async () => {
        await complete()
        await writeCloudRun(home, { channel: "latest", version: "0.5.1" })
        expect(
          await sessionStart({ ...CLOUD, CLAUDE_PLUGIN_ROOT: await pluginFolder("0.4.0") }),
        ).toEqual({ stdout: "", stderr: "", code: 0 })
        await onDev()
        expect(await sessionStart(CLOUD)).toEqual({ stdout: "", stderr: "", code: 0 })
      })

      test("is for a cloud session only", async () => {
        await onDev()
        expect(await sessionStart({ CLAUDE_PLUGIN_ROOT: await pluginFolder("0.5.0") })).toEqual({
          stdout: "",
          stderr: "",
          code: 0,
        })
      })
    })

    test("names the line once when setup is incomplete too, because the setup line already does", async () => {
      await answerTelemetry(home)
      const text = await said()
      expect(text).toContain("setup is incomplete")
      expect(text.split(CLOUD_SETUP_COMMAND)).toHaveLength(2)
      expect(text).not.toContain("no record that")
    })

    test("still reports a missing run when the setup notice is only a note that does not name the line", async () => {
      await complete()
      const file = join(home, ".claude", "settings.json")
      const { autoCompactWindow: _window, ...withoutWindow } = (await Bun.file(
        file,
      ).json()) as Record<string, unknown>
      await writeFile(file, JSON.stringify(withoutWindow))
      // The compaction question is answered, so the missing window is a note, not a missing key.
      await Effect.runPromise(recordCompactionAnswer(env(CLOUD), file, "keep"))
      const text = await said()
      expect(text).toContain("compacts at the model's default window")
      expect(text).not.toContain("setup is incomplete")
      expect(text).toContain("no record that the environment's setup script ran")
      expect(text.split(cloudSetupLine("claude", "latest"))).toHaveLength(2)
    })

    test("names the release channel as an open question while none is saved, and a local session is never asked", async () => {
      await complete()
      await answerTelemetry(home)
      await writeCloudRun(home, { channel: null })
      const text = await said()
      expect(text.split("\n")).toHaveLength(1)
      expect(text).toContain("setup has open questions (release channel)")
      expect(text).toContain("Load the holyagent:setup skill before the user's task")
      // The same container read as a local session, set up for it: nothing to ask.
      await completeSetup(home)
      await answerTelemetry(home)
      expect(await sessionStart({})).toEqual({ stdout: "", stderr: "", code: 0 })
    })

    test("says nothing outside a cloud session, or with the Claude Code integration off", async () => {
      await complete()
      await writeCloudRun(home, { failed: ["! ctx7: down"] })
      expect(context((await sessionStart({})).stdout)).not.toContain("cloud setup run")
      await Bun.write(
        join(home, ".holyagent", "config.json"),
        JSON.stringify({ claude: { enable: false } }),
      )
      expect(await said()).not.toContain("cloud setup run")
    })

    test("treats a record it cannot read as missing, and keeps hand-written text short and plain", async () => {
      await complete()
      await Bun.write(join(home, ".holyagent", "cloud-setup.json"), "{not json")
      expect(await said()).toContain("no record that the environment's setup script ran")
      await writeCloudRun(home, { failed: [`! x:\u001b[2J${"a".repeat(500)}`] })
      const text = await said()
      expect(text).toContain("cloud setup run")
      expect(text).not.toContain("\u001b")
      expect(text.length).toBeLessThan(600)
    })
  })

  test("in a cloud session names the environment setup script when setup is incomplete, then prints nothing, and writes no file", async () => {
    await answerTelemetry(home)
    const before = [...(await files(home)), ...(await files(project))]
    const incomplete = await sessionStart({ CLAUDE_CODE_REMOTE: "true" })
    expect(incomplete.code).toBe(0)
    const text = context(incomplete.stdout)
    expect(text).toContain("setup is incomplete")
    expect(text).toContain(CLOUD_SETUP_COMMAND)
    expect(text).toContain("takes effect from the next new session")
    expect(await sessionStart({})).toMatchObject({ code: 0 })
    expect([...(await files(home)), ...(await files(project))]).toEqual(before)
    // What the environment script writes (no plugin entries) completes setup there.
    await installPrograms(home)
    await writeCompleteSettings(join(home, ".claude"), { cloud: true })
    await writeCloudRun(home)
    await answerTelemetry(home, true, { releaseChannel: "latest" })
    expect(await sessionStart({ CLAUDE_CODE_REMOTE: "true" })).toEqual({
      stdout: "",
      stderr: "",
      code: 0,
    })
  })

  test("in a cloud session with no compaction window adds the default-window line once, and nothing once a window is set", async () => {
    await answerTelemetry(home, true, { releaseChannel: "latest" })
    await installPrograms(home)
    const file = await writeCompleteSettings(join(home, ".claude"), { cloud: true })
    await writeCloudRun(home)
    const { autoCompactWindow: _window, ...rest } = (await Bun.file(file).json()) as Record<
      string,
      unknown
    >
    await writeFile(file, JSON.stringify(rest))
    const text = context((await sessionStart({ CLAUDE_CODE_REMOTE: "true" })).stdout)
    expect(text.split("compacts at the model's default window")).toHaveLength(2)
    expect(text.split("\n")).toHaveLength(1)
    // The same session folder and settings outside a cloud session: the incomplete line only.
    expect(context((await sessionStart({})).stdout)).not.toContain("default window")
    await writeFile(file, JSON.stringify({ ...rest, autoCompactWindow: 400000 }))
    expect(await sessionStart({ CLAUDE_CODE_REMOTE: "true" })).toEqual({
      stdout: "",
      stderr: "",
      code: 0,
    })
  })

  test("sits between the root rules and the reminder for another main thread, once", async () => {
    await answerTelemetry(home)
    const text = context((await sessionStart({}, "general-purpose")).stdout)
    expect(text.split("holyagent:setup skill")).toHaveLength(2)
    expect(text.indexOf("holyagent:setup skill")).toBeLessThan(text.lastIndexOf(SESSION_REMINDER))
    expect(text.endsWith(`\n\n${SESSION_REMINDER}`)).toBe(true)
  })

  test("is part of the context of a project with state and stays within the budget", async () => {
    const created = await Effect.runPromise(
      run(["intent", "create"], {
        cwd: project,
        env: stateEnv(),
        stdin: Effect.succeed('{"objective":"Ship it"}'),
      }),
    )
    expect(created.code).toBe(0)
    for (const agent of ["holyagent", "general-purpose"]) {
      const text = context((await sessionStart({}, agent)).stdout)
      expect(text).toContain("holyagent:setup skill")
      expect(text).toContain("Ship it")
      expect(text.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
    }
    await completeSetup(home)
    expect(context((await sessionStart({})).stdout)).not.toContain("holyagent:setup skill")
  })
})

describe("the compaction line of the SessionStart hook", () => {
  const userFile = () => join(home, ".claude", "settings.json")
  /** The complete user settings plus `extra`, with ctx7 installed, so nothing else is missing. */
  const complete = async (extra: Record<string, unknown>) => {
    await installPrograms(home)
    const file = await writeCompleteSettings(join(home, ".claude"))
    const written = (await Bun.file(file).json()) as {
      modelSettings?: { [model: string]: object }
    }
    // A per-model entry joins the root's effort setup wrote for that model; it does not replace it.
    const modelSettings = { ...written.modelSettings }
    for (const [model, entry] of Object.entries(
      (extra["modelSettings"] ?? {}) as { [model: string]: object },
    ))
      modelSettings[model] = { ...modelSettings[model], ...entry }
    await writeFile(file, JSON.stringify({ ...written, ...extra, modelSettings }))
  }

  test("adds nothing while the default holds", async () => {
    await complete({})
    expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
    await complete({ modelSettings: { "claude-opus-5-5": { autoCompactWindow: 400000 } } })
    expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
  })

  test("adds no setup line for an effort or model of the user's own", async () => {
    await complete({})
    const file = userFile()
    const written = (await Bun.file(file).json()) as object
    await writeFile(
      file,
      JSON.stringify({
        ...written,
        modelSettings: {
          "claude-opus-5-6": { effortLevel: "medium" },
          "claude-opus-5-5": { effortLevel: "max" },
          "claude-fable-5-2": { autoCompactWindow: 400000 },
          "claude-sonnet-5-6": { autoCompactWindow: 400000 },
          "claude-sonnet-5-5": { effortLevel: "low" },
        },
      }),
    )
    expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
  })

  test.each([
    [
      "a larger per-model window",
      { modelSettings: { "claude-opus-5-5": { autoCompactWindow: 1000000 } } },
    ],
    ["autoCompactEnabled false", { autoCompactEnabled: false }],
    [
      "a larger CLAUDE_CODE_AUTO_COMPACT_WINDOW in the settings env",
      {
        env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97", CLAUDE_CODE_AUTO_COMPACT_WINDOW: "1000000" },
      },
    ],
  ])(
    "is one line suggesting /autocompact auto all and the keep answer for %s, and no setup repair",
    async (_name, extra) => {
      await complete(extra)
      const notice = await Effect.runPromise(setupNotice(env()))
      expect(notice).toStartWith("holyagent: compaction:")
      expect(notice).toContain("/autocompact auto all")
      expect(notice).not.toContain("\n")
      expect(notice).toContain("--compaction keep")
      expect(notice).not.toContain("setup is incomplete")
    },
  )

  test("joins an incomplete setup in the same line", async () => {
    await complete({ autoCompactEnabled: false })
    await Bun.write(userFile(), JSON.stringify({ autoCompactEnabled: false }))
    const notice = await Effect.runPromise(setupNotice(env()))
    expect(notice).toContain("setup is incomplete")
    expect(notice).toContain("/autocompact auto all")
    expect(notice).not.toContain("\n")
  })

  describe("a recorded keep answer", () => {
    const OVERRIDE = { autoCompactEnabled: false }
    const localFile = () => join(project, ".claude", "settings.local.json")
    const projectFile = () => join(project, ".claude", "settings.json")
    const answer = (file: string, value: "apply" | "keep") =>
      Effect.runPromise(recordCompactionAnswer({ HOME: home }, file, value))

    test("silences the line for the user settings", async () => {
      await complete(OVERRIDE)
      expect(await Effect.runPromise(setupNotice(env()))).toContain("/autocompact auto all")
      await answer(userFile(), "keep")
      expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
    })

    test("silences the line for the local settings of the session folder", async () => {
      await complete(OVERRIDE)
      await mkdir(dirname(localFile()), { recursive: true })
      await answer(localFile(), "keep")
      expect(await Effect.runPromise(setupNotice(env(), project))).toBeUndefined()
      // Another folder has no such answer.
      expect(await Effect.runPromise(setupNotice(env()))).toContain("/autocompact auto all")
    })

    test("does not silence it when the answer is apply, or is the shared project file's", async () => {
      await complete(OVERRIDE)
      await answer(userFile(), "apply")
      await answer(projectFile(), "keep")
      expect(await Effect.runPromise(setupNotice(env(), project))).toContain(
        "/autocompact auto all",
      )
    })

    test("leaves an incomplete setup reported and drops only the compaction sentence", async () => {
      await installPrograms(home)
      await mkdir(join(home, ".claude"), { recursive: true })
      await writeFile(userFile(), JSON.stringify(OVERRIDE))
      await answer(userFile(), "keep")
      const notice = await Effect.runPromise(setupNotice(env()))
      expect(notice).toContain("setup is incomplete")
      expect(notice).not.toContain("compaction")
    })
  })

  test("stays silent when the user settings cannot be read", async () => {
    await installPrograms(home)
    await mkdir(join(home, ".claude"), { recursive: true })
    await writeFile(userFile(), "not json")
    expect(await Effect.runPromise(setupNotice(env()))).toBeUndefined()
  })

  describe("the project's compaction question", () => {
    const projectFile = () => join(project, ".claude", "settings.json")
    const recordKeep = async () => {
      await Effect.runPromise(recordCompactionAnswer({ HOME: home }, projectFile(), "keep"))
    }
    const withoutCompaction = async () => {
      await installPrograms(home)
      const file = await writeCompleteSettings(join(home, ".claude"))
      const {
        autoCompactWindow: _w,
        env: _e,
        ...rest
      } = (await Bun.file(file).json()) as Record<string, unknown>
      await writeFile(file, JSON.stringify(rest))
      await mkdir(join(project, ".git"), { recursive: true })
    }

    test("a project file that kept it out of the shared settings satisfies the compaction keys", async () => {
      await withoutCompaction()
      expect(await Effect.runPromise(setupNotice(env(), project))).toContain("user settings keys")
      await mkdir(dirname(projectFile()), { recursive: true })
      await writeFile(projectFile(), JSON.stringify({}))
      await recordKeep()
      expect(await Effect.runPromise(setupNotice(env(), project))).toBeUndefined()
    })
  })
})
