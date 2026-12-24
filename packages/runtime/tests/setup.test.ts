import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import { doctor } from "@holyagent/core/setup/doctor.ts"
import { applyDefaults } from "@holyagent/core/setup/json-file.ts"
import { missingSettingKeys, userSettingsDefaults } from "@holyagent/core/setup/settings.ts"
import { setup, type SetupOptions } from "@holyagent/core/setup/steps.ts"
import { Effect } from "effect"

import { Context7ProbeTransport } from "../../core/src/setup/ctx7-anonymous.ts"
import { EMPTY_BUNFIG, Shell } from "../src/setup/shell.ts"
import { fakeShell, scratch, writeCompleteSettings } from "./setup-fixture.ts"

/** The command line of a global install: no env file, the plugin's empty config, then the add. */
const bunAdd = (packageName: string) =>
  `bun --no-env-file --config=${EMPTY_BUNFIG} add -g ${packageName}`

/** The answer apply, for a user who wants Claude Code's built-in git instructions dropped. */
const APPLY_GIT = { gitInstructions: "apply" } as const

/** No answer to a Claude Code choice: setup's default, which keeps Claude Code's git instructions. */
const BOTH: SetupOptions = {
  subagentCacheTtl: "5m",
  claude: {},
  dryRun: false,
  skipCtx7: false,
}

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-setup-")
  home = made.directory
  remove = made.remove
})
afterEach(() => remove())

const claudeDirectory = () => join(home, ".claude")
const settingsFile = () => join(claudeDirectory(), "settings.json")

const write = async (relative: string, content: string) => {
  const file = join(home, relative)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, content)
}
const read = (file: string) => Bun.file(file).text()
const readJson = async (file: string) => JSON.parse(await read(file)) as Record<string, unknown>

/** The artifacts of the Context7 skill. */
const markCtx7Skill = () =>
  Promise.all([
    write(".claude/skills/find-docs/SKILL.md", "x"),
    write(".claude/rules/context7.md", "x"),
  ])

const env = (extra: Record<string, string> = {}) => ({ HOME: home, ...extra })

const checkDoctorRepair = (
  environment: ReturnType<typeof env>,
  shell: ReturnType<typeof fakeShell>,
  failure?: "install" | "rate-limit",
) =>
  Effect.runPromise(
    doctor(environment, { fix: true }).pipe(
      Effect.provideService(Context7ProbeTransport, {
        run: ({ args, env: isolated }) =>
          Effect.gen(function* () {
            expect(isolated).not.toHaveProperty("CONTEXT7_API_KEY")
            if (args.includes("add")) {
              expect(args).toContain("--ignore-scripts")
              if (failure === "install") return { exitCode: 1, stderr: "offline", stdout: "" }
              // Simulate the installation becoming visible to the passive PATH check.
              return yield* Effect.gen(function* () {
                return yield* (yield* Shell).run(
                  "bun",
                  ["--no-env-file", `--config=${EMPTY_BUNFIG}`, "add", "-g", "ctx7"],
                  { cwd: isolated.HOME! },
                )
              }).pipe(Effect.provide(shell.layer))
            }
            if (args[0] === "docs" && failure === "rate-limit")
              return { exitCode: 1, stderr: "429 private upstream value", stdout: "" }
            const stdout =
              args[0] === "--version"
                ? "0.13.1"
                : args[0] === "library"
                  ? '[{"id":"/reactjs/react.dev"}]'
                  : '{"codeSnippets":[],"infoSnippets":[{"content":"React useState example"}]}'
            return { exitCode: 0, stderr: "", stdout }
          }),
      }),
      Effect.provide(shell.layer),
    ),
  )

/** Files under a directory, by relative path; nothing when it does not exist. */
const tree = (directory: string) =>
  readdir(directory, { recursive: true }).catch(() => [] as Array<string>)

const SETTINGS_KEYS = [
  "attribution.commit",
  "attribution.pr",
  "attribution.sessionUrl",
  "agent",
  "subagentPromptCacheTtl",
  "autoCompactWindow",
  "env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE",
  "modelSettings.claude-opus-5-6.effortLevel",
  "modelSettings.claude-opus-5-5.effortLevel",
  "modelSettings.claude-fable-5-2.effortLevel",
  "modelSettings.claude-sonnet-5-6.effortLevel",
  "modelSettings.claude-sonnet-5-5.effortLevel",
  "extraKnownMarketplaces.holyagent",
  "enabledPlugins.holyagent@holyagent",
]

/** The key only the answer apply writes: Claude Code's git instructions stay in force without it. */
const GIT_KEY = "includeGitInstructions"

describe("holyagent setup", () => {
  test("on a fresh machine installs ctx7 and merges the user settings", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    const report = await Effect.runPromise(setup(env(), BOTH).pipe(Effect.provide(shell.layer)))
    expect(shell.lines()).toEqual([bunAdd("ctx7")])
    expect(report.ok).toBe(true)
    expect(report.lines.filter((line) => line.startsWith("- "))).toEqual([])
    for (const key of SETTINGS_KEYS) {
      expect(report.lines.some((line) => line.startsWith(`+ ${key}:`))).toBe(true)
    }
    const settings = await readJson(settingsFile())
    expect(settings).not.toHaveProperty(GIT_KEY)
    expect(settings.agent).toBe("holyagent:holyagent")
    expect(settings.subagentPromptCacheTtl).toBe("5m")
    expect(settings.enabledPlugins).toEqual({ "holyagent@holyagent": true })
    expect(settings).not.toHaveProperty("permissions")
    expect(settings.modelSettings).toEqual({
      "claude-opus-5-6": { effortLevel: "medium" },
      "claude-opus-5-5": { effortLevel: "high" },
      "claude-fable-5-2": { effortLevel: "high" },
      "claude-sonnet-5-6": { effortLevel: "xhigh" },
      "claude-sonnet-5-5": { effortLevel: "xhigh" },
    })
    expect(settings.autoCompactWindow).toBe(400000)
    expect(settings.env).toEqual({ CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97" })
  })

  test("without an answer, Claude Code's git instructions stay in force: no note, no question, nothing written", async () => {
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.ok).toBe(true)
    expect(report.lines.some((line) => line.includes(GIT_KEY))).toBe(false)
    expect(report.lines.some((line) => /not answered|git instructions/i.test(line))).toBe(false)
    for (const key of SETTINGS_KEYS)
      expect(report.lines.some((line) => line.startsWith(`+ ${key}:`))).toBe(true)
    expect(report.lines.at(-1)).toBe(`added ${SETTINGS_KEYS.length}`)
    const settings = await readJson(settingsFile())
    expect(settings).not.toHaveProperty(GIT_KEY)
    expect(settings).not.toHaveProperty("permissions")
    // A second run has nothing to say about it either.
    const again = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(again.lines.some((line) => line.includes(GIT_KEY))).toBe(false)
    expect(again.lines.at(-1)).toBe("no changes")
  })

  test("the answer apply writes includeGitInstructions false, once, and setup never re-adds it", async () => {
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const answered = await Effect.runPromise(
      setup(env(), { ...BOTH, claude: APPLY_GIT, skipCtx7: true }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(answered.lines).toContain(`+ ${GIT_KEY}: added false`)
    expect(answered.lines.at(-1)).toBe(`added ${SETTINGS_KEYS.length + 1}`)
    expect((await readJson(settingsFile()))[GIT_KEY]).toBe(false)
    // The user removes the key later: setup, run without the answer, leaves it out.
    const { [GIT_KEY]: _removed, ...rest } = await readJson(settingsFile())
    await writeFile(settingsFile(), JSON.stringify(rest))
    const again = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(again.lines.some((line) => line.includes(GIT_KEY))).toBe(false)
    expect(await readJson(settingsFile())).not.toHaveProperty(GIT_KEY)
  })

  test("the answer keep writes nothing to the settings and records the answer", async () => {
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const kept = await Effect.runPromise(
      setup(env(), { ...BOTH, claude: { gitInstructions: "keep" }, skipCtx7: true }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(kept.ok).toBe(true)
    expect(kept.lines).toContain(
      "= includeGitInstructions: keeping Claude Code's git instructions; answer recorded",
    )
    expect(await readJson(settingsFile())).not.toHaveProperty(GIT_KEY)
    expect(await tree(join(claudeDirectory(), "holyagent"))).not.toEqual([])
    const again = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(again.lines.some((line) => line.includes(GIT_KEY))).toBe(false)
    expect(again.lines.at(-1)).toBe("no changes")
  })

  test("a dry run of an answer writes and records nothing", async () => {
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const dry = await Effect.runPromise(
      setup(env(), {
        ...BOTH,
        claude: { gitInstructions: "keep" },
        dryRun: true,
        skipCtx7: true,
      }).pipe(Effect.provide(shell.layer)),
    )
    expect(dry.lines).toContain(
      "~ includeGitInstructions: would keep Claude Code's git instructions and record the answer",
    )
    expect(await tree(home)).toEqual([])
    const after = await Effect.runPromise(
      setup(env(), { ...BOTH, dryRun: true, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(after.lines.some((line) => line.includes(GIT_KEY))).toBe(false)
  })

  test("a value the user set for includeGitInstructions is never reported or replaced", async () => {
    for (const value of [true, false]) {
      await write(".claude/settings.json", JSON.stringify({ [GIT_KEY]: value }))
      const shell = fakeShell({ commands: ["bun", "ctx7"] })
      const report = await Effect.runPromise(
        setup(env(), { ...BOTH, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
      )
      expect(report.lines.some((line) => line.includes(GIT_KEY))).toBe(false)
      expect((await readJson(settingsFile()))[GIT_KEY]).toBe(value)
    }
  })

  test("an applied answer never replaces a value the user set, and a user's deny list stays untouched", async () => {
    await write(
      ".claude/settings.json",
      JSON.stringify({
        includeGitInstructions: true,
        permissions: { deny: ["Bash(rm:*)", "WebSearch"] },
        modelSettings: { "claude-opus-5-5": { autoCompactWindow: 300000 } },
      }),
    )
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      setup(env(), { ...BOTH, claude: APPLY_GIT, skipCtx7: true }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(report.ok).toBe(true)
    expect(report.lines).toContain("~ includeGitInstructions: kept true (recommended false)")
    expect(report.lines.some((line) => /permissions/.test(line))).toBe(false)
    const settings = await readJson(settingsFile())
    expect(settings).toMatchObject({
      includeGitInstructions: true,
      permissions: { deny: ["Bash(rm:*)", "WebSearch"] },
    })
    expect(settings.modelSettings).toEqual({
      "claude-opus-5-6": { effortLevel: "medium" },
      "claude-opus-5-5": { autoCompactWindow: 300000, effortLevel: "high" },
      "claude-fable-5-2": { effortLevel: "high" },
      "claude-sonnet-5-6": { effortLevel: "xhigh" },
      "claude-sonnet-5-5": { effortLevel: "xhigh" },
    })
  })

  test("setup replaces the developer's own effort for any of the five models and reports each replaced value", async () => {
    await write(
      ".claude/settings.json",
      JSON.stringify({
        modelSettings: {
          "claude-opus-5-6": { effortLevel: "max" },
          "claude-opus-5-5": { autoCompactWindow: 300000, effortLevel: "xhigh" },
          "claude-fable-5-2": { effortLevel: "low" },
          "claude-sonnet-5-6": { effortLevel: "high" },
          "claude-sonnet-5-5": { effortLevel: "medium" },
        },
      }),
    )
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.ok).toBe(true)
    expect(report.lines).toContain(
      '~ modelSettings.claude-opus-5-6.effortLevel: replaced "max" with "medium"',
    )
    expect(report.lines).toContain(
      '~ modelSettings.claude-opus-5-5.effortLevel: replaced "xhigh" with "high"',
    )
    expect(report.lines).toContain(
      '~ modelSettings.claude-fable-5-2.effortLevel: replaced "low" with "high"',
    )
    expect(report.lines).toContain(
      '~ modelSettings.claude-sonnet-5-6.effortLevel: replaced "high" with "xhigh"',
    )
    expect(report.lines).toContain(
      '~ modelSettings.claude-sonnet-5-5.effortLevel: replaced "medium" with "xhigh"',
    )
    expect((await readJson(settingsFile())).modelSettings).toEqual({
      "claude-opus-5-6": { effortLevel: "medium" },
      "claude-opus-5-5": { autoCompactWindow: 300000, effortLevel: "high" },
      "claude-fable-5-2": { effortLevel: "high" },
      "claude-sonnet-5-6": { effortLevel: "xhigh" },
      "claude-sonnet-5-5": { effortLevel: "xhigh" },
    })
    const second = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(
        Effect.provide(fakeShell({ commands: ["bun", "ctx7"] }).layer),
      ),
    )
    expect(second.lines.filter((line) => line.includes("effortLevel"))).toEqual([
      '= modelSettings.claude-opus-5-6.effortLevel: already "medium"',
      '= modelSettings.claude-opus-5-5.effortLevel: already "high"',
      '= modelSettings.claude-fable-5-2.effortLevel: already "high"',
      '= modelSettings.claude-sonnet-5-6.effortLevel: already "xhigh"',
      '= modelSettings.claude-sonnet-5-5.effortLevel: already "xhigh"',
    ])
  })

  test("a model entry without effortLevel, as /effort auto leaves it, is written by setup but never reported missing", async () => {
    await write(
      ".claude/settings.json",
      JSON.stringify({ modelSettings: { "claude-opus-5-5": { autoCompactWindow: 300000 } } }),
    )
    const before = await Effect.runPromise(missingSettingKeys(settingsFile()))
    expect(before).not.toContain("modelSettings.claude-opus-5-5.effortLevel")
    expect(before).toContain("modelSettings.claude-opus-5-6.effortLevel")
    expect(before).toContain("modelSettings.claude-fable-5-2.effortLevel")
    expect(before).toContain("modelSettings.claude-sonnet-5-6.effortLevel")
    expect(before).toContain("modelSettings.claude-sonnet-5-5.effortLevel")
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.ok).toBe(true)
    expect(report.lines).toContain('+ modelSettings.claude-opus-5-5.effortLevel: added "high"')
    expect((await readJson(settingsFile())).modelSettings).toEqual({
      "claude-opus-5-6": { effortLevel: "medium" },
      "claude-opus-5-5": { autoCompactWindow: 300000, effortLevel: "high" },
      "claude-fable-5-2": { effortLevel: "high" },
      "claude-sonnet-5-6": { effortLevel: "xhigh" },
      "claude-sonnet-5-5": { effortLevel: "xhigh" },
    })
    expect(await Effect.runPromise(missingSettingKeys(settingsFile()))).toEqual([])
  })

  test("a missing agent is a missing key that doctor names and --fix writes; an agent the user set is never missing and stays", async () => {
    await writeCompleteSettings(claudeDirectory())
    const { agent: _agent, ...without } = await readJson(settingsFile())
    await writeFile(settingsFile(), JSON.stringify(without))
    expect(await Effect.runPromise(missingSettingKeys(settingsFile()))).toEqual(["agent"])
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const before = await Effect.runPromise(
      doctor(env(), { fix: false }).pipe(Effect.provide(shell.layer)),
    )
    expect(before.ok).toBe(false)
    expect(before.lines.find((line) => line.startsWith("FAIL settings"))).toContain("lacks agent;")
    const fixed = await Effect.runPromise(
      doctor(env(), { fix: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(fixed.ok).toBe(true)
    expect(fixed.lines).toContain('+ agent: added "holyagent:holyagent"')
    expect((await readJson(settingsFile())).agent).toBe("holyagent:holyagent")
    // The user's own agent is no gap, and nothing writes over it.
    await writeFile(settingsFile(), JSON.stringify({ ...without, agent: "my-agent" }))
    expect(await Effect.runPromise(missingSettingKeys(settingsFile()))).toEqual([])
    await Effect.runPromise(doctor(env(), { fix: true }).pipe(Effect.provide(shell.layer)))
    expect((await readJson(settingsFile())).agent).toBe("my-agent")
  })

  test("after setup the model and the effort are the user's: a changed value or a cleared entry is never missing and nothing reverts it", async () => {
    await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(
        Effect.provide(fakeShell({ commands: ["bun", "ctx7"] }).layer),
      ),
    )
    const written = await readJson(settingsFile())
    await writeFile(
      settingsFile(),
      JSON.stringify({
        ...written,
        modelSettings: {
          "claude-opus-5-6": { effortLevel: "medium" },
          "claude-opus-5-5": { effortLevel: "max" },
          "claude-fable-5-2": { autoCompactWindow: 300000 },
          "claude-sonnet-5-6": { autoCompactWindow: 300000 },
          "claude-sonnet-5-5": { effortLevel: "low" },
        },
      }),
    )
    const after = await readFile(settingsFile(), "utf8")
    expect(await Effect.runPromise(missingSettingKeys(settingsFile()))).toEqual([])
    const report = await Effect.runPromise(
      doctor(env(), { fix: false }).pipe(
        Effect.provide(fakeShell({ commands: ["bun", "ctx7"] }).layer),
      ),
    )
    expect(report.lines.find((line) => line.startsWith("ok   settings"))).toBeDefined()
    expect(report.lines.some((line) => line.includes("effortLevel"))).toBe(false)
    expect(await readFile(settingsFile(), "utf8")).toBe(after)
  })

  test("doctor --fix that adds another missing key keeps the user's effort, a cleared entry included, and adds a model's missing entry", async () => {
    await writeCompleteSettings(claudeDirectory())
    const complete = await readJson(settingsFile())
    const { subagentPromptCacheTtl: _missing, ...without } = complete
    await writeFile(
      settingsFile(),
      JSON.stringify({
        ...without,
        modelSettings: {
          "claude-opus-5-5": { effortLevel: "max" },
          "claude-fable-5-2": { autoCompactWindow: 300000 },
        },
      }),
    )
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const fixed = await Effect.runPromise(
      doctor(env(), { fix: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(fixed.ok).toBe(true)
    expect(fixed.lines).toContain('+ subagentPromptCacheTtl: added "5m"')
    expect(fixed.lines.some((line) => line.includes("replaced"))).toBe(false)
    const settings = await readJson(settingsFile())
    expect(settings.subagentPromptCacheTtl).toBe("5m")
    expect(settings.modelSettings).toEqual({
      "claude-opus-5-6": { effortLevel: "medium" },
      "claude-opus-5-5": { effortLevel: "max" },
      "claude-fable-5-2": { autoCompactWindow: 300000 },
      "claude-sonnet-5-6": { effortLevel: "xhigh" },
      "claude-sonnet-5-5": { effortLevel: "xhigh" },
    })
  })

  test("setup with keepEffort completes the missing keys and keeps every model entry's effort, while a plain run replaces it", async () => {
    const own = {
      "claude-opus-5-5": { effortLevel: "max" },
      "claude-fable-5-2": { autoCompactWindow: 300000 },
    }
    await write(".claude/settings.json", JSON.stringify({ modelSettings: own }))
    const kept = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true, keepEffort: true }).pipe(
        Effect.provide(fakeShell({ commands: ["bun", "ctx7"] }).layer),
      ),
    )
    expect(kept.ok).toBe(true)
    expect(kept.lines.some((line) => line.includes("replaced"))).toBe(false)
    expect(kept.lines.some((line) => line.includes("claude-opus-5-5.effortLevel"))).toBe(false)
    expect(kept.lines).toContain('+ subagentPromptCacheTtl: added "5m"')
    expect(kept.lines).toContain('+ modelSettings.claude-opus-5-6.effortLevel: added "medium"')
    expect(kept.lines).toContain('+ modelSettings.claude-sonnet-5-6.effortLevel: added "xhigh"')
    expect(kept.lines).toContain('+ modelSettings.claude-sonnet-5-5.effortLevel: added "xhigh"')
    expect((await readJson(settingsFile())).modelSettings).toEqual({
      ...own,
      "claude-opus-5-6": { effortLevel: "medium" },
      "claude-sonnet-5-6": { effortLevel: "xhigh" },
      "claude-sonnet-5-5": { effortLevel: "xhigh" },
    })
    const plain = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(
        Effect.provide(fakeShell({ commands: ["bun", "ctx7"] }).layer),
      ),
    )
    expect(plain.lines).toContain(
      '~ modelSettings.claude-opus-5-5.effortLevel: replaced "max" with "high"',
    )
    expect((await readJson(settingsFile())).modelSettings).toEqual({
      "claude-opus-5-6": { effortLevel: "medium" },
      "claude-opus-5-5": { effortLevel: "high" },
      "claude-fable-5-2": { autoCompactWindow: 300000, effortLevel: "high" },
      "claude-sonnet-5-6": { effortLevel: "xhigh" },
      "claude-sonnet-5-5": { effortLevel: "xhigh" },
    })
  })

  test("every child runs from the home directory, and bun add -g reads no env file and only the empty config", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    await Effect.runPromise(
      setup(env({ CONTEXT7_API_KEY: "ctx7sk-test" }), BOTH).pipe(Effect.provide(shell.layer)),
    )
    expect(shell.calls.map((call) => call.command)).toEqual(["bun"])
    for (const call of shell.calls) expect(call.cwd).toBe(home)
    for (const call of shell.calls.filter((entry) => entry.command === "bun"))
      expect(call.args.slice(0, 3)).toEqual(["--no-env-file", `--config=${EMPTY_BUNFIG}`, "add"])
  })

  test("a second run with everything in place prints only = lines and changes nothing", async () => {
    await markCtx7Skill()
    const first = fakeShell({ commands: ["bun", "ctx7"] })
    const run1 = await Effect.runPromise(setup(env(), BOTH).pipe(Effect.provide(first.layer)))
    expect(run1.ok).toBe(true)
    const settingsAfterFirst = await read(settingsFile())

    const second = fakeShell({ commands: ["bun", "ctx7"] })
    const run2 = await Effect.runPromise(setup(env(), BOTH).pipe(Effect.provide(second.layer)))
    expect(second.calls).toEqual([])
    expect(run2.ok).toBe(true)
    expect(run2.lines.filter((line) => /^[+!~-] /.test(line))).toEqual([])
    expect(run2.lines.some((line) => line.includes(GIT_KEY))).toBe(false)
    expect(run2.lines.filter((line) => line.startsWith("= "))).toHaveLength(
      SETTINGS_KEYS.length + 1,
    )
    expect(run2.lines.at(-1)).toBe("no changes")
    expect(await read(settingsFile())).toBe(settingsAfterFirst)
  })

  test("never changes a user setting that is already set, and keeps the keys it does not know", async () => {
    await write(
      ".claude/settings.json",
      JSON.stringify({
        theme: "dark",
        includeGitInstructions: true,
        subagentPromptCacheTtl: "1h",
        attribution: { commit: "Co-Authored-By: me" },
        permissions: { deny: ["Bash(rm:*)"], allow: ["Read"] },
        enabledPlugins: { "other@market": true },
      }),
    )
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.ok).toBe(true)
    const settings = await readJson(settingsFile())
    expect(settings).toMatchObject({
      theme: "dark",
      includeGitInstructions: true,
      subagentPromptCacheTtl: "1h",
      attribution: { commit: "Co-Authored-By: me", pr: "", sessionUrl: false },
      permissions: { deny: ["Bash(rm:*)"], allow: ["Read"] },
      enabledPlugins: { "other@market": true, "holyagent@holyagent": true },
    })
    expect(report.lines.some((line) => line.includes(GIT_KEY))).toBe(false)
    expect(report.lines).toContain('~ subagentPromptCacheTtl: kept "1h" (recommended "5m")')
  })

  test("--subagent-cache-ttl 1h sets that value", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    await Effect.runPromise(
      setup(env(), { ...BOTH, subagentCacheTtl: "1h", skipCtx7: true }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect((await readJson(settingsFile())).subagentPromptCacheTtl).toBe("1h")
  })

  test("reads the user settings from CLAUDE_CONFIG_DIR when it is set", async () => {
    const configured = join(home, "elsewhere")
    const shell = fakeShell({ commands: ["bun"] })
    await Effect.runPromise(
      setup(env({ CLAUDE_CONFIG_DIR: configured }), { ...BOTH, skipCtx7: true }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(await Bun.file(join(configured, "settings.json")).exists()).toBe(true)
    expect(await Bun.file(settingsFile()).exists()).toBe(false)
  })

  test("--dry-run says what it would do and writes and runs nothing", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    const report = await Effect.runPromise(
      setup(env({ CONTEXT7_API_KEY: "ctx7sk-test" }), { ...BOTH, dryRun: true }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(shell.calls).toEqual([])
    expect(report.ok).toBe(true)
    expect(report.lines).toContain("+ ctx7: would install with bun add -g ctx7")
    expect(report.lines.at(-1)).toBe(`dry run: would add ${SETTINGS_KEYS.length}, nothing written`)
    expect(await tree(home)).toEqual([])
  })

  test("a failed step prints ! and the later steps still run; the report is not ok", async () => {
    const shell = fakeShell({
      commands: ["bun"],
      respond: (line) =>
        line === bunAdd("ctx7") ? { exitCode: 1, stderr: "network down\nmore" } : undefined,
    })
    const report = await Effect.runPromise(setup(env(), BOTH).pipe(Effect.provide(shell.layer)))
    expect(report.ok).toBe(false)
    expect(report.lines).toContain("! bun add -g ctx7: failed (exit 1): network down")
    expect(report.lines.at(-1)).toBe(`added ${SETTINGS_KEYS.length}`)
    expect(await Bun.file(settingsFile()).exists()).toBe(true)
  })

  test("a settings file that is not a JSON object is reported and left exactly as it was", async () => {
    await write(".claude/settings.json", "[1]")
    const shell = fakeShell({ commands: ["bun"] })
    const report = await Effect.runPromise(setup(env(), BOTH).pipe(Effect.provide(shell.layer)))
    expect(report.ok).toBe(false)
    expect(report.lines.find((line) => line.startsWith("! user settings"))).toContain(
      "is not a JSON object",
    )
    expect(await read(settingsFile())).toBe("[1]")
    expect(shell.lines()).toContain(bunAdd("ctx7"))
  })

  test("the skip flag leaves ctx7 alone", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    const report = await Effect.runPromise(
      setup(env(), { ...BOTH, skipCtx7: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(shell.calls).toEqual([])
    expect(report.lines).toContain("- ctx7: skipped by flag")
  })

  test("leaves existing Context7 instructions and credentials untouched", async () => {
    await markCtx7Skill()
    await write(".config/context7/credentials.json", "credentials")
    await write(".agents/skills/context7-cli/SKILL.md", "user skill")
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    await Effect.runPromise(
      setup(env({ CONTEXT7_API_KEY: "secret" }), BOTH).pipe(Effect.provide(shell.layer)),
    )
    expect(shell.calls).toEqual([])
    expect(await read(join(home, ".config/context7/credentials.json"))).toBe("credentials")
    expect(await read(join(home, ".agents/skills/context7-cli/SKILL.md"))).toBe("user skill")
    expect(await read(join(home, ".claude/skills/find-docs/SKILL.md"))).toBe("x")
    expect(await read(join(home, ".claude/rules/context7.md"))).toBe("x")
  })

  test("in a claude.ai cloud session installs ctx7 like anywhere else and merges the settings", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    const report = await Effect.runPromise(
      setup(env({ CLAUDE_CODE_REMOTE: "true", CONTEXT7_API_KEY: "ctx7sk-test" }), BOTH).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(shell.lines()).toEqual([bunAdd("ctx7")])
    expect(report.ok).toBe(true)
    expect(report.lines.filter((line) => line.startsWith("- "))).toEqual([])
    // claude.ai syncs the plugin itself, so no marketplace or plugin entry is written.
    expect(Object.keys(await readJson(settingsFile())).toSorted()).toEqual([
      "agent",
      "attribution",
      "autoCompactWindow",
      "env",
      "modelSettings",
      "subagentPromptCacheTtl",
    ])
  })
})

describe("this repository's settings", () => {
  test(".claude/settings.json carries the keys that setup writes by default but installs no plugin", async () => {
    const project = (await Bun.file(
      join(import.meta.dir, "../../../.claude/settings.json"),
    ).json()) as Record<string, unknown>
    const { merged } = applyDefaults({}, userSettingsDefaults("1h", {}))
    const install = ["extraKnownMarketplaces", "enabledPlugins"]
    // The root agent, the compaction defaults and the root's per-model effort reach this
    // repository's sessions through each developer's user settings: the project file installs no
    // plugin, so an agent it named would point at one a developer may not have.
    const perDeveloper = ["agent", "autoCompactWindow", "env", "modelSettings"]
    for (const key of Object.keys(merged))
      if (![...install, ...perDeveloper].includes(key)) expect(project[key]).toEqual(merged[key])
    // A plugin installed by the repository would shadow the one each developer installs.
    for (const key of install) expect(project).not.toHaveProperty(key)
  })
})

/** The one informational line doctor prints on a machine that does not use Pi. */
const NOT_IN_USE =
  "~ pi: not in use (HOLYAGENT_HOST is not pi and pi is not on PATH); Pi checks skipped"

describe("holyagent doctor", () => {
  test("passes when bun, ctx7 and the settings keys are in place", async () => {
    await writeCompleteSettings(claudeDirectory())
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      doctor(env(), { fix: false }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.ok).toBe(true)
    expect(report.lines).toEqual([
      "ok   bun: /fake/bin/bun",
      "ok   ctx7: /fake/bin/ctx7",
      `ok   settings: ${settingsFile()}`,
      NOT_IN_USE,
    ])
    expect(shell.calls).toEqual([])
  })

  test("finds ctx7 in Bun's bin directory as setup does, with a PATH hint", async () => {
    await writeCompleteSettings(claudeDirectory())
    const shell = fakeShell({ commands: ["bun"], bunBinCommands: ["ctx7"] })
    const report = await Effect.runPromise(
      doctor(env(), { fix: false }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.ok).toBe(true)
    expect(report.lines[1]).toBe(
      "ok   ctx7: /fake/.bun/bin/ctx7 (not on PATH; add its directory to PATH)",
    )
    expect(shell.calls).toEqual([])
  })

  describe("Claude Code's git instructions, which stay in force by default", () => {
    const mentions = (lines: ReadonlyArray<string>) =>
      lines.filter((line) => line.includes("includeGitInstructions"))
    const readyShell = () => fakeShell({ commands: ["bun", "ctx7"] })
    const diagnose = (fix: boolean) =>
      Effect.runPromise(doctor(env(), { fix }).pipe(Effect.provide(readyShell().layer)))

    test("an unset key with no recorded answer prints no note and no failure", async () => {
      await writeCompleteSettings(claudeDirectory())
      expect(await readJson(settingsFile())).not.toHaveProperty(GIT_KEY)
      const report = await diagnose(false)
      expect(report.ok).toBe(true)
      expect(report.lines.some((line) => line.startsWith("FAIL "))).toBe(false)
      expect(mentions(report.lines)).toEqual([])
    })

    test("--fix prints nothing about it and leaves the settings as they are", async () => {
      await writeCompleteSettings(claudeDirectory())
      const before = await read(settingsFile())
      const report = await diagnose(true)
      expect(report.ok).toBe(true)
      expect(mentions(report.lines)).toEqual([])
      expect(await read(settingsFile())).toBe(before)
    })

    test("a recorded answer or any value of the key changes nothing", async () => {
      await writeCompleteSettings(claudeDirectory())
      const shell = fakeShell({ commands: ["bun", "ctx7"] })
      await Effect.runPromise(
        setup(env(), { ...BOTH, claude: { gitInstructions: "keep" }, skipCtx7: true }).pipe(
          Effect.provide(shell.layer),
        ),
      )
      expect(mentions((await diagnose(false)).lines)).toEqual([])
      await writeFile(
        settingsFile(),
        JSON.stringify({ ...(await readJson(settingsFile())), includeGitInstructions: true }),
      )
      expect(mentions((await diagnose(false)).lines)).toEqual([])
    })
  })

  test("an empty settings.json counts as an empty object: doctor names the missing keys, --fix fills them", async () => {
    await mkdir(claudeDirectory(), { recursive: true })
    await writeFile(settingsFile(), "")
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const before = await Effect.runPromise(
      doctor(env(), { fix: false }).pipe(Effect.provide(shell.layer)),
    )
    expect(before.lines.find((line) => line.startsWith("FAIL settings"))).toContain(
      "lacks attribution.commit",
    )
    const fixed = await Effect.runPromise(
      doctor(env(), { fix: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(fixed.ok).toBe(true)
    expect((await readJson(settingsFile())).subagentPromptCacheTtl).toBe("5m")
  })

  test("a modelSettings entry of the user's own passes the check and stays as it is", async () => {
    await writeCompleteSettings(claudeDirectory())
    const complete = await readJson(settingsFile())
    const own = {
      "claude-opus-5-6": { effortLevel: "medium" },
      "claude-opus-5-5": { autoCompactWindow: 450000 },
      "claude-fable-5-2": { effortLevel: "xhigh" },
      "claude-sonnet-5-6": { autoCompactWindow: 450000 },
      "claude-sonnet-5-5": { effortLevel: "low" },
    }
    await writeFile(settingsFile(), JSON.stringify({ ...complete, modelSettings: own }))
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      doctor(env(), { fix: true }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.ok).toBe(true)
    expect(report.lines.find((line) => line.startsWith("ok   settings"))).toBeDefined()
    expect((await readJson(settingsFile())).modelSettings).toEqual(own)
  })

  test("fails on each missing piece, checks the user settings, and has no plugin or canary check", async () => {
    const shell = fakeShell({ commands: [] })
    const cwdSettings = join(process.cwd(), ".claude", "settings.json")
    const report = await Effect.runPromise(
      doctor(env(), { fix: false }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.ok).toBe(false)
    expect(report.lines.map((line) => line.slice(0, 10))).toEqual([
      "FAIL bun: ",
      "FAIL ctx7:",
      "FAIL setti",
      "~ pi: not ",
    ])
    expect(report.lines[2]).toContain(settingsFile())
    expect(report.lines[2]).not.toContain(cwdSettings)
    expect(report.lines[2]).toContain("lacks attribution.commit")
    expect(report.lines.join("\n")).not.toMatch(/plugin list|canary|marketplace add/i)
    expect(shell.calls).toEqual([])
  })

  test("a settings file that is not a JSON object is a failing line", async () => {
    await write(".claude/settings.json", "[1]")
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      doctor(env(), { fix: false }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.ok).toBe(false)
    expect(report.lines.find((line) => line.startsWith("FAIL settings"))).toContain(
      "is not a JSON object",
    )
    expect(await read(settingsFile())).toBe("[1]")
  })

  test("--fix runs the missing setup steps, then checks again", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    const report = await checkDoctorRepair(env({ CONTEXT7_API_KEY: "ctx7sk-test" }), shell)
    expect(shell.lines()).toEqual([bunAdd("ctx7")])
    expect(report.ok).toBe(true)
    expect(report.lines).toContain("= ctx7 0.13.1: anonymous public documentation verified")
    const lines = report.lines
    expect(lines.slice(-4, -1)).toEqual([
      "ok   bun: /fake/bin/bun",
      "ok   ctx7: /fake/bin/ctx7",
      `ok   settings: ${settingsFile()}`,
    ])
    // The fix merged the keys and says nothing about Claude Code's git instructions, which stay in force.
    expect(lines.some((line) => line.includes("includeGitInstructions"))).toBe(false)
    expect(lines.at(-1)).toBe(NOT_IN_USE)
  })

  test("--fix runs only the steps behind a failing check", async () => {
    await writeCompleteSettings(claudeDirectory())
    const shell = fakeShell({ commands: ["bun"] })
    const report = await checkDoctorRepair(env({ CONTEXT7_API_KEY: "k" }), shell)
    expect(shell.lines().every((line) => line.includes("ctx7"))).toBe(true)
    expect(report.ok).toBe(true)
  })

  test("--fix that cannot fix a thing still exits not ok and says which", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    const report = await checkDoctorRepair(env(), shell, "install")
    expect(report.ok).toBe(false)
    expect(report.lines).toContain(
      "! ctx7: public ctx7 installation failed; check registry access without adding credentials",
    )
    expect(report.lines.filter((line) => line.startsWith("FAIL "))).toHaveLength(1)
  })

  test("doctor repair does not turn a rate limit and a present launcher into readiness", async () => {
    const shell = fakeShell({ commands: ["bun"] })
    const report = await checkDoctorRepair(env(), shell, "rate-limit")
    expect(report.ok).toBe(false)
    expect(report.lines).toContain("ok   ctx7: /fake/bin/ctx7")
    expect(report.lines).toContain(
      "! ctx7: anonymous ctx7 documentation query failed: the public rate limit was reached",
    )
    expect(report.lines.join("\n")).not.toContain("private upstream value")
  })
})
