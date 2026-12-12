import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, readdir, writeFile } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { CONTEXT_BUDGET, SESSION_REMINDER } from "../src/cli/sessioncontext.ts"
import { setupNotice } from "../src/setup/check.ts"
import { recordCompactionAnswer, recordGitAnswer } from "../src/setup/record.ts"
import { CLOUD_SETUP_COMMAND } from "../src/setup/settings.ts"
import { completeSetup, installPrograms, scratch, writeCompleteSettings } from "./setup-fixture.ts"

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

const files = (directory: string) => readdir(directory, { recursive: true })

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
    await installPrograms(home)
    const file = await writeCompleteSettings(join(home, ".claude"))
    expect(await Bun.file(file).json()).not.toHaveProperty("includeGitInstructions")
    expect(await sessionStart({})).toEqual({ stdout: "", stderr: "", code: 0 })
  })

  test("never names includeGitInstructions in the setup line", async () => {
    const result = await sessionStart({})
    expect(context(result.stdout)).not.toContain("includeGitInstructions")
  })

  test("recognizes the isolated ctx7 install with no PATH changes or startup probe", async () => {
    const overlay = join(home, "holyagent user root")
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

  test("in a cloud session names the environment setup script when setup is incomplete, then prints nothing, and writes no file", async () => {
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
    expect(await sessionStart({ CLAUDE_CODE_REMOTE: "true" })).toEqual({
      stdout: "",
      stderr: "",
      code: 0,
    })
  })

  test("in a cloud session with no compaction window adds the default-window line once, and nothing once a window is set", async () => {
    await installPrograms(home)
    const file = await writeCompleteSettings(join(home, ".claude"), { cloud: true })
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
          "claude-opus-5-5": { effortLevel: "max" },
          "claude-fable-5-2": { autoCompactWindow: 400000 },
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
