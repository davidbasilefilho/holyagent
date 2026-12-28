import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, readdir, realpath, stat, symlink, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"

import { doctor } from "@holyagent/core/setup/doctor.ts"
import { installedScope, type Scope, scopeNotices } from "@holyagent/core/setup/scope.ts"
import { setup } from "@holyagent/core/setup/steps.ts"
import { $ } from "bun"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { fakeShell, scratch } from "./setup-fixture.ts"
import { GIT_ENV } from "./vcs-fixtures.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-setup-scope-")
  home = made.directory
  remove = made.remove
  // The scope resolves the real paths of the working directory and the git top-level, and trusts
  // a top-level only when it holds a .git entry.
  await mkdir(nested(), { recursive: true })
  await mkdir(join(repo(), ".git"), { recursive: true })
})
afterEach(() => remove())

const repo = () => join(home, "repo")
const nested = () => join(repo(), "packages", "app")
const userFile = () => join(home, "claude", "settings.json")
const projectFile = () => join(repo(), ".claude", "settings.json")
const localFile = () => join(repo(), ".claude", "settings.local.json")

const env = (extra: Record<string, string> = {}) => ({
  HOME: home,
  CLAUDE_CONFIG_DIR: join(home, "claude"),
  ...extra,
})

const write = async (file: string, value: unknown) => {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(value))
}
const readJson = async (file: string) => (await Bun.file(file).json()) as Record<string, unknown>
const exists = (file: string) => Bun.file(file).exists()

/** A fake shell whose `git rev-parse --show-toplevel` answers with the repository folder. */
const insideRepo = () =>
  fakeShell({
    commands: ["bun"],
    respond: (line) =>
      line === "git rev-parse --show-toplevel" ? { stdout: `${repo()}\n` } : undefined,
  })

/**
 * The answer apply, so the runs below write every key setup can write, `includeGitInstructions`
 * included. Without it, the default, Claude Code's git instructions stay in force and setup writes
 * and reports nothing for them.
 */
const APPLY_GIT = { gitInstructions: "apply" } as const

type Extra = {
  subagentCacheTtl?: "1h" | "5m"
  undo?: boolean
  dryRun?: boolean
  claude?:
    | typeof APPLY_GIT
    | { gitInstructions: "keep" }
    | { gitInstructions?: "apply" | "keep"; compaction: "apply" | "keep" }
    | {}
}

const options = (scope: Scope, extra: Extra = {}) => ({
  scope,
  cwd: nested(),
  subagentCacheTtl: "1h" as const,
  claude: APPLY_GIT,
  dryRun: false,
  skipCtx7: true,
  ...extra,
})

const runSetup = (scope: Scope, extra: Extra = {}) =>
  Effect.runPromise(setup(env(), options(scope, extra)).pipe(Effect.provide(insideRepo().layer)))

const recordFile = () => join(home, "claude", "holyagent", "setup-records.json")
const fileOf = (scope: Scope) =>
  scope === "user" ? userFile() : scope === "project" ? projectFile() : localFile()

/**
 * The keys earlier versions wrote and recorded for the removed `--deny-native-web` and
 * `--opus-high-effort`.
 */
const EARLIER_KEYS = [
  { path: ["permissions", "deny"], value: ["WebSearch", "WebFetch"] },
  { path: ["modelSettings", "claude-opus-5-5", "effortLevel"], value: "high" },
] as const

/**
 * Leaves the settings file of `scope` as an earlier version of setup did with every opt-in on: what
 * setup writes today plus the keys of the removed flags, all written and recorded as added.
 */
const runEarlierSetup = async (scope: Scope) => {
  await runSetup(scope)
  const file = fileOf(scope)
  const written = await readJson(file)
  const models = (written["modelSettings"] ?? {}) as { [model: string]: object }
  await write(file, {
    ...written,
    permissions: { deny: ["WebSearch", "WebFetch"] },
    modelSettings: {
      ...models,
      "claude-opus-5-5": { ...models["claude-opus-5-5"], effortLevel: "high" },
    },
  })
  const record = (await readJson(recordFile())) as {
    files: { [file: string]: { keys: Array<object> } }
  }
  record.files[resolve(file)]?.keys.push(...EARLIER_KEYS)
  await Bun.write(recordFile(), JSON.stringify(record))
}

describe("holyagent setup --scope", () => {
  test("project writes .claude/settings.json in the git top-level, with every key", async () => {
    const report = await runSetup("project")
    expect(report.ok).toBe(true)
    expect(report.lines[1]).toBe(projectFile())
    const written = await readJson(projectFile())
    expect(written).toMatchObject({
      includeGitInstructions: false,
      extraKnownMarketplaces: { holyagent: { source: { source: "github" } } },
      enabledPlugins: { "holyagent@holyagent": true },
    })
    expect(written).not.toHaveProperty("permissions")
    expect(written).not.toHaveProperty("modelSettings")
    expect(report.lines.some((line) => line.includes("effortLevel"))).toBe(false)
    expect(await exists(userFile())).toBe(false)
    expect(await exists(localFile())).toBe(false)
  })

  test("doctor names a value an earlier setup wrote and HolyAgent has changed since, setup updates it, and a value the user chose stays", async () => {
    const path = "claude-opus-5-6"
    const check = async () =>
      (
        await Effect.runPromise(
          doctor(env(), { fix: false, cwd: nested() }).pipe(Effect.provide(insideRepo().layer)),
        )
      ).lines.filter((line) => line.includes("an earlier setup wrote"))
    await runSetup("user")
    expect(await check()).toEqual([])
    // The file and the record as an earlier version left them.
    const aged = async (file: string) =>
      Bun.write(
        file,
        (await Bun.file(file).text()).replaceAll('"1h"', '"5m"').replaceAll('"medium"', '"high"'),
      )
    await aged(userFile())
    const own = await check()
    // The user changed both by hand, so the record does not match and nothing is said.
    expect(own).toEqual([])
    await aged(recordFile())
    const [line, ...others] = await check()
    expect(others).toEqual([])
    expect(line).toContain('subagentPromptCacheTtl is still "5m", now "1h"')
    expect(line).toContain(`modelSettings.${path}.effortLevel is still "high", now "medium"`)
    expect(line).toContain("holyagent setup claude")

    const updated = await runSetup("user")
    expect(updated.lines).toContain('~ subagentPromptCacheTtl: replaced "5m" with "1h"')
    expect(await check()).toEqual([])

    await runSetup("user", { subagentCacheTtl: "5m" })
    expect(await readJson(userFile())).toMatchObject({ subagentPromptCacheTtl: "5m" })
    await runSetup("user")
    expect(await readJson(userFile())).toMatchObject({ subagentPromptCacheTtl: "5m" })
    expect(await check()).toEqual([])
  })

  test("project settings never get the root's effort, whatever the file holds", async () => {
    await write(projectFile(), { modelSettings: { "claude-opus-5-5": { effortLevel: "xhigh" } } })
    const report = await runSetup("project")
    expect(report.lines.some((line) => line.includes("effortLevel"))).toBe(false)
    expect((await readJson(projectFile()))["modelSettings"]).toEqual({
      "claude-opus-5-5": { effortLevel: "xhigh" },
    })
  })

  test.skipIf(process.platform === "win32")(
    "the record file is readable by its owner alone",
    async () => {
      await runSetup("project")
      const record = join(home, "claude", "holyagent", "setup-records.json")
      expect((await stat(record)).mode & 0o777).toBe(0o600)
    },
  )

  test("outside a repository the current directory holds .claude", async () => {
    const shell = fakeShell({
      commands: ["bun"],
      respond: (line) =>
        line === "git rev-parse --show-toplevel"
          ? { exitCode: 128, stderr: "fatal: not a git repository" }
          : undefined,
    })
    await mkdir(nested(), { recursive: true })
    await Effect.runPromise(setup(env(), options("project")).pipe(Effect.provide(shell.layer)))
    expect(await exists(join(nested(), ".claude", "settings.json"))).toBe(true)
    expect(await exists(projectFile())).toBe(false)
  })
})

describe("holyagent setup --undo", () => {
  test("takes back what earlier versions recorded for the removed flags, and leaves the rest, in the chosen scope only", async () => {
    await runSetup("user")
    await runEarlierSetup("project")
    await write(projectFile(), { ...(await readJson(projectFile())), theme: "dark" })
    const report = await runSetup("project", { undo: true })
    expect(report.ok).toBe(true)
    expect(report.lines).toContain("- includeGitInstructions: removed false")
    expect(report.lines).toContain('- permissions.deny: removed ["WebSearch","WebFetch"]')
    expect(report.lines).toContain('- modelSettings.claude-opus-5-5.effortLevel: removed "high"')
    expect(report.lines.at(-1)).toBe("removed 10")
    // Every parent setup filled is dropped; the user's own key stays.
    expect(await readJson(projectFile())).toEqual({ theme: "dark" })
    // The user scope still holds its keys.
    expect(await readJson(userFile())).toMatchObject({ includeGitInstructions: false })
  })

  test("a recorded value that was changed stays and is reported with ~; the rest of its parent goes", async () => {
    await runEarlierSetup("project")
    const written = await readJson(projectFile())
    await write(projectFile(), {
      ...written,
      includeGitInstructions: true,
      attribution: { ...(written["attribution"] as object), commit: "Co-Authored-By: me" },
      modelSettings: {
        "claude-opus-5-5": { effortLevel: "xhigh" },
        "claude-sonnet-5-5": { effortLevel: "low" },
      },
    })
    const report = await runSetup("project", { undo: true })
    expect(report.lines).toContain("~ includeGitInstructions: kept true (setup writes false)")
    expect(report.lines).toContain(
      '~ modelSettings.claude-opus-5-5.effortLevel: kept "xhigh" (setup writes "high")',
    )
    expect(report.lines).toContain('- subagentPromptCacheTtl: removed "1h"')
    expect(await readJson(projectFile())).toEqual({
      includeGitInstructions: true,
      attribution: { commit: "Co-Authored-By: me" },
      modelSettings: {
        "claude-opus-5-5": { effortLevel: "xhigh" },
        "claude-sonnet-5-5": { effortLevel: "low" },
      },
    })
  })

  test("keeps a deny entry setup did not add and drops only the ones it added", async () => {
    await runEarlierSetup("project")
    const written = await readJson(projectFile())
    await write(projectFile(), {
      ...written,
      permissions: { deny: ["Bash(rm:*)", "WebSearch", "WebFetch"], allow: ["Read"] },
    })
    const report = await runSetup("project", { undo: true })
    expect(report.lines).toContain('- permissions.deny: removed ["WebSearch","WebFetch"]')
    expect(await readJson(projectFile())).toEqual({
      permissions: { deny: ["Bash(rm:*)"], allow: ["Read"] },
    })
  })

  test("a value setup did not record adding is kept with ~, even when it equals setup's", async () => {
    // Set by the user before setup ran: the same values, but setup added none of them.
    await write(projectFile(), {
      includeGitInstructions: false,
      enabledPlugins: { "holyagent@holyagent": true },
      permissions: { deny: ["WebSearch", "WebFetch"] },
    })
    await runSetup("project")
    const report = await runSetup("project", { undo: true })
    expect(report.lines).toContain(
      "~ includeGitInstructions: kept false (setup did not record adding it; remove it by hand if you want it gone)",
    )
    // The deny list belongs to a removed flag: with no record of it, setup has nothing to say about it.
    expect(report.lines.some((line) => line.includes("permissions"))).toBe(false)
    expect(report.lines).toContain('- subagentPromptCacheTtl: removed "1h"')
    const after = await readJson(projectFile())
    expect(after).toMatchObject({
      includeGitInstructions: false,
      enabledPlugins: { "holyagent@holyagent": true },
      permissions: { deny: ["WebSearch", "WebFetch"] },
    })
    expect(after).not.toHaveProperty("subagentPromptCacheTtl")
  })

  test("the record is per file and cleared by --undo, so a second undo changes nothing", async () => {
    await runSetup("project")
    await runSetup("local")
    await runSetup("project", { undo: true })
    expect(await readJson(projectFile())).toEqual({})
    expect(await readJson(localFile())).toMatchObject({ includeGitInstructions: false })
    // The project record is gone: values written again by hand are no longer setup's.
    await write(projectFile(), { includeGitInstructions: false })
    const again = await runSetup("project", { undo: true })
    expect(again.lines.at(-1)).toBe("no changes")
    expect(await readJson(projectFile())).toEqual({ includeGitInstructions: false })
    // The local record survived.
    expect((await runSetup("local", { undo: true })).lines.at(-1)).toBe("removed 16")
  })

  test("a record that does not decode fails the step and changes nothing", async () => {
    await runSetup("project")
    const record = join(home, "claude", "holyagent", "setup-records.json")
    await Bun.write(record, JSON.stringify({ files: {}, extra: 1 }))
    const before = await Bun.file(projectFile()).text()
    const report = await runSetup("project", { undo: true })
    expect(report.ok).toBe(false)
    expect(report.lines.some((line) => line.startsWith("! project settings: "))).toBe(true)
    expect(await Bun.file(projectFile()).text()).toBe(before)
  })

  test("--dry-run reports the removals and writes nothing", async () => {
    await runSetup("local")
    const before = await Bun.file(localFile()).text()
    const report = await runSetup("local", { undo: true, dryRun: true })
    expect(report.lines.at(-1)).toBe("dry run: would remove 16, nothing written")
    expect(await Bun.file(localFile()).text()).toBe(before)
  })

  test("a settings file that is not an object fails the step and stays untouched", async () => {
    await mkdir(dirname(projectFile()), { recursive: true })
    await writeFile(projectFile(), "[1]")
    const report = await runSetup("project", { undo: true })
    expect(report.ok).toBe(false)
    expect(report.lines.some((line) => line.startsWith("! project settings: "))).toBe(true)
    expect(await Bun.file(projectFile()).text()).toBe("[1]")
  })
})

describe("holyagent setup --scope guards", () => {
  /** A fake shell whose git names `top` as the top-level. */
  const namingTop = (top: string) =>
    fakeShell({
      commands: ["bun"],
      respond: (line) =>
        line === "git rev-parse --show-toplevel" ? { stdout: `${top}\n` } : undefined,
    })

  test("a git top-level that is not above the current directory is ignored, and the report says so", async () => {
    // A crafted core.worktree makes git name a directory the working directory is not in.
    const elsewhere = join(home, "elsewhere")
    await mkdir(elsewhere, { recursive: true })
    const report = await Effect.runPromise(
      setup(env(), options("project")).pipe(Effect.provide(namingTop(elsewhere).layer)),
    )
    expect(report.ok).toBe(true)
    expect(report.lines[1]).toBe(
      `~ project settings: git names ${elsewhere} as the top-level, which is not the current directory or an ancestor holding a .git entry; using ${nested()}`,
    )
    expect(report.lines[2]).toBe(join(nested(), ".claude", "settings.json"))
    expect(await exists(join(nested(), ".claude", "settings.json"))).toBe(true)
    expect(await readdir(elsewhere)).toEqual([])
  })

  test("a git top-level without a .git entry is ignored, even above the working directory", async () => {
    // A crafted core.worktree can name an ancestor, such as the home folder, that is no repository.
    const ancestor = join(home, "plain")
    const inside = join(ancestor, "work")
    await mkdir(inside, { recursive: true })
    const report = await Effect.runPromise(
      setup(env(), { ...options("project"), cwd: inside }).pipe(
        Effect.provide(namingTop(ancestor).layer),
      ),
    )
    expect(report.lines[1]).toBe(
      `~ project settings: git names ${ancestor} as the top-level, which is not the current directory or an ancestor holding a .git entry; using ${inside}`,
    )
    expect(await exists(join(inside, ".claude", "settings.json"))).toBe(true)
    expect(await exists(join(ancestor, ".claude", "settings.json"))).toBe(false)
  })

  test.skipIf(process.platform === "win32")(
    "a symlinked .claude folder is refused and nothing is written",
    async () => {
      const target = join(home, "target")
      await mkdir(target, { recursive: true })
      await symlink(target, join(repo(), ".claude"))
      for (const scope of ["project", "local"] as const) {
        for (const undo of [false, true]) {
          const report = await runSetup(scope, { undo })
          expect(report.ok).toBe(false)
          expect(
            report.lines.some(
              (line) =>
                line.startsWith("! ") && line.includes("is a symlink") && line.includes(".claude"),
            ),
          ).toBe(true)
        }
      }
      expect(await readdir(target)).toEqual([])
    },
  )

  test.skipIf(process.platform === "win32")(
    "a symlinked settings file is refused and its target stays as it was",
    async () => {
      const victim = join(home, "victim.json")
      await writeFile(victim, "{}")
      await mkdir(dirname(projectFile()), { recursive: true })
      await symlink(victim, projectFile())
      const report = await runSetup("project")
      expect(report.ok).toBe(false)
      expect(report.lines.some((line) => line.startsWith("! project settings: "))).toBe(true)
      expect(await Bun.file(victim).text()).toBe("{}")
      expect(await exists(userFile())).toBe(false)
    },
  )

  test.skipIf(process.platform === "win32")(
    "doctor reports a symlinked target as a failing settings check and fixes nothing",
    async () => {
      const victim = join(home, "victim.json")
      await writeFile(victim, "{}")
      await mkdir(dirname(localFile()), { recursive: true })
      await symlink(victim, localFile())
      const shell = fakeShell({
        commands: ["bun", "ctx7"],
        respond: (line) =>
          line === "git rev-parse --show-toplevel" ? { stdout: `${repo()}\n` } : undefined,
      })
      const report = await Effect.runPromise(
        doctor(env(), { fix: true, scope: "local", cwd: nested() }).pipe(
          Effect.provide(shell.layer),
        ),
      )
      expect(report.ok).toBe(false)
      expect(report.lines.find((line) => line.startsWith("FAIL settings"))).toContain(
        "is a symlink",
      )
      expect(await Bun.file(victim).text()).toBe("{}")
    },
  )

  test.skipIf(process.platform === "win32")(
    "the user scope still writes through a symlinked settings file",
    async () => {
      const real = join(home, "dotfiles", "settings.json")
      await mkdir(dirname(real), { recursive: true })
      await writeFile(real, "{}")
      await mkdir(dirname(userFile()), { recursive: true })
      await symlink(real, userFile())
      const report = await runSetup("user")
      expect(report.ok).toBe(true)
      expect(await readJson(real)).toMatchObject({ subagentPromptCacheTtl: "1h" })
    },
  )
})

describe("holyagent doctor --scope", () => {
  test("checks the file of the scope and --fix merges into it", async () => {
    const shell = fakeShell({
      commands: ["bun", "ctx7"],
      respond: (line) =>
        line === "git rev-parse --show-toplevel" ? { stdout: `${repo()}\n` } : undefined,
    })
    const check = (fix: boolean) =>
      Effect.runPromise(
        doctor(env(), { fix, scope: "project", cwd: nested() }).pipe(Effect.provide(shell.layer)),
      )
    const failing = await check(false)
    expect(failing.ok).toBe(false)
    expect(failing.lines.find((line) => line.startsWith("FAIL settings"))).toContain(
      `${projectFile()} lacks`,
    )
    expect(failing.lines.join("\n")).toContain("--scope project")
    const fixed = await check(true)
    expect(fixed.ok).toBe(true)
    expect(fixed.lines).toContain(`ok   settings: ${projectFile()}`)
    // The compaction keys wait for an answer in the shared file, so neither check nor fix needs them.
    expect(await readJson(projectFile())).not.toHaveProperty("autoCompactWindow")
    expect(await exists(userFile())).toBe(false)
  })
})

/** Runs one command line in-process from `cwd`; the config folder is a temp folder. */
const cli = async (argv: ReadonlyArray<string>, cwd: string) => {
  // Scope tests must not install real Pi packages merely because pi is on the developer PATH.
  await write(join(home, ".holyagent", "config.json"), { pi: { enable: false } })
  return Effect.runPromise(
    run(argv, {
      cwd,
      env: { HOME: home, CLAUDE_CONFIG_DIR: join(home, "claude"), PATH: process.env.PATH },
      stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
    }),
  )
}

describe("--scope as a command flag", () => {
  test("finds the git top-level from a nested directory, then --undo backs it out", async () => {
    await mkdir(nested(), { recursive: true })
    await $`git init -q ${repo()}`.quiet()
    // Git names the real path, which differs from the temp path where a temp folder is a link.
    const file = join(await realpath(repo()), ".claude", "settings.json")
    const added = await cli(["setup", "--scope", "project", "--skip-ctx7"], nested())
    expect(added.code).toBe(0)
    expect(added.stdout).toContain(`${file}\n`)
    expect(await exists(file)).toBe(true)
    expect(await exists(join(nested(), ".claude", "settings.json"))).toBe(false)
    expect(await exists(userFile())).toBe(false)

    const undone = await cli(["setup", "--scope", "project", "--undo"], nested())
    expect(undone.code).toBe(0)
    expect(undone.stdout).toEndWith("removed 7\n")
    expect(await readJson(file)).toEqual({})
  })
})

describe("the default scope is user unless the local settings enable the plugin", () => {
  const enabled = { enabledPlugins: { "holyagent@holyagent": true } }
  const disabled = { enabledPlugins: { "holyagent@holyagent": false } }
  const files = () => ({ local: localFile(), project: projectFile(), user: userFile() })
  const DEFAULT = "~ scope: user (default)"
  /** The repository is a real one, so the project and local files sit in its top-level. */
  const initRepo = async () => {
    await $`git init -q ${repo()}`.quiet()
    const top = await realpath(repo())
    return {
      local: join(top, ".claude", "settings.local.json"),
      project: join(top, ".claude", "settings.json"),
      user: userFile(),
    }
  }

  test.each([[["local"]], [["local", "project"]], [["local", "user"]]] as const)(
    "setup uses local when the plugin is enabled in %p",
    async (where) => {
      const target = await initRepo()
      for (const scope of where) await write(files()[scope], enabled)
      const result = await cli(["setup", "--skip-ctx7"], nested())
      expect(result.code).toBe(0)
      expect(result.stdout.split("\n")[0]).toBe(
        `~ scope: local (inferred: holyagent@holyagent is enabled in ${target.local})`,
      )
      expect(result.stdout).not.toContain("--scope project targets it")
      expect(await readJson(target.local)).toMatchObject({ subagentPromptCacheTtl: "1h" })
      if (!where.some((name) => name === "project"))
        expect(await exists(target.project)).toBe(false)
      if (!where.some((name) => name === "user")) expect(await exists(target.user)).toBe(false)
    },
  )

  test.each([
    ["nowhere", {}],
    ["the user settings only", { user: enabled }],
    [
      "another plugin, or not true, in the local file",
      { local: { enabledPlugins: { "other@holyagent": true } } },
    ],
  ] as const)(
    "setup uses user, with no extra line, when the plugin is enabled in %s",
    async (_name, where) => {
      const target = await initRepo()
      for (const [scope, value] of Object.entries(where)) {
        await write(files()[scope as keyof ReturnType<typeof files>], value)
      }
      const result = await cli(["setup", "--skip-ctx7"], nested())
      expect(result.code).toBe(0)
      const lines = result.stdout.split("\n")
      expect(lines[0]).toBe(DEFAULT)
      expect(lines[1]).not.toStartWith("~ scope:")
      expect(await readJson(target.user)).toMatchObject({ subagentPromptCacheTtl: "1h" })
      expect(await exists(target.project)).toBe(false)
      expect(await readJson(target.local).catch(() => ({}))).not.toHaveProperty(
        "subagentPromptCacheTtl",
      )
    },
  )

  test("a committed project file that enables the plugin leaves the scope at user and names itself", async () => {
    const target = await initRepo()
    await write(files().project, enabled)
    const result = await cli(["setup", "--skip-ctx7"], nested())
    expect(result.code).toBe(0)
    const lines = result.stdout.split("\n")
    expect(lines[0]).toBe(DEFAULT)
    expect(lines[1]).toBe(
      `~ scope: the repository enables HolyAgent in ${target.project}; --scope project targets it`,
    )
    expect(await readJson(target.project)).toEqual(enabled)
    expect(await exists(target.local)).toBe(false)
    expect(await readJson(target.user)).toMatchObject({ subagentPromptCacheTtl: "1h" })

    const doctored = await cli(["doctor"], nested())
    expect(doctored.stdout.split("\n").slice(0, 2)).toEqual([
      "ok   scope: user (default)",
      `~ scope: the repository enables HolyAgent in ${target.project}; --scope project targets it`,
    ])
    expect(doctored.stdout).toContain(`ok   settings: ${target.user}`)
  })

  test("a tracked local file that enables the plugin leaves the scope at user and names itself", async () => {
    const target = await initRepo()
    await write(files().local, enabled)
    await $`git -C ${repo()} add -f .claude/settings.local.json`.quiet()
    const notice = `~ scope: ${target.local} enables HolyAgent but git tracks it, so it is not taken for your own uncommitted file; using user; --scope local targets it`
    const result = await cli(["setup", "--skip-ctx7"], nested())
    expect(result.code).toBe(0)
    const lines = result.stdout.split("\n")
    expect(lines[0]).toBe(DEFAULT)
    expect(lines[1]).toBe(notice)
    expect(await readJson(target.local)).toEqual(enabled)
    expect(await readJson(target.user)).toMatchObject({ subagentPromptCacheTtl: "1h" })

    const doctored = await cli(["doctor"], nested())
    expect(doctored.stdout.split("\n").slice(0, 2)).toEqual(["ok   scope: user (default)", notice])
  })

  test("a folder that is not a git work tree never infers local", async () => {
    // No repository: the scope looks in the working directory, where nothing says the file is the user's.
    const file = join(nested(), ".claude", "settings.local.json")
    await write(file, enabled)
    const result = await cli(["setup", "--skip-ctx7"], nested())
    expect(result.code).toBe(0)
    const lines = result.stdout.split("\n")
    expect(lines[0]).toBe(DEFAULT)
    expect(lines[1]).toBe(
      `~ scope: ${file} enables HolyAgent but the folder is not a trusted git work tree, so it is not taken for your own uncommitted file; using user; --scope local targets it`,
    )
    expect(await readJson(file)).toEqual(enabled)
    expect(await readJson(userFile())).toMatchObject({ subagentPromptCacheTtl: "1h" })
  })

  test("a git that cannot answer is treated as tracking the file", async () => {
    const file = join(repo(), ".claude", "settings.local.json")
    await write(file, enabled)
    const resolved = await Effect.runPromise(
      installedScope(nested()).pipe(
        Effect.provide(
          fakeShell({
            commands: [],
            respond: (line) =>
              line === "git rev-parse --show-toplevel"
                ? { stdout: `${repo()}\n` }
                : line.startsWith("git ls-files")
                  ? { exitCode: 128 }
                  : undefined,
          }).layer,
        ),
      ),
    )
    expect(resolved).toMatchObject({ scope: "user", source: "default" })
    expect(scopeNotices(resolved)).toEqual([
      `${file} enables HolyAgent but git could not say whether it tracks it, so it is not taken for your own uncommitted file; using user; --scope local targets it`,
    ])
  })

  test("a .claude committed as a submodule never infers local", async () => {
    const top = await realpath(repo())
    const inner = join(top, ".claude")
    const file = join(inner, "settings.local.json")
    await write(file, enabled)
    // Use a real nested repository in place, without a submodule clone or transport process.
    // Git must finish (or be killed and reaped) before afterEach can remove the scratch tree.
    const setupDeadline = performance.now() + 12_000
    const git = (cwd: string, ...args: string[]) => {
      const timeout = Math.ceil(setupDeadline - performance.now())
      if (timeout <= 0) throw new Error(`submodule fixture budget expired before git ${args[0]}`)
      const result = Bun.spawnSync(
        [
          "git",
          "-c",
          "user.name=t",
          "-c",
          "user.email=t@example.com",
          "-c",
          "commit.gpgsign=false",
          "-c",
          `core.hooksPath=${join(home, "no-hooks")}`,
          "-c",
          "maintenance.auto=false",
          ...args,
        ],
        { cwd, env: { ...process.env, ...GIT_ENV }, timeout, killSignal: "SIGKILL" },
      )
      if (!result.success)
        throw new Error(
          `submodule fixture git ${args.join(" ")} failed (${result.exitCode}): ${result.stderr.toString()}`,
        )
      return result.stdout.toString().trim()
    }
    git(top, "init", "-q")
    git(inner, "init", "-q")
    git(inner, "add", "--", "settings.local.json")
    git(inner, "commit", "-qm", "inner")
    const innerHead = git(inner, "rev-parse", "HEAD")
    await writeFile(
      join(top, ".gitmodules"),
      '[submodule ".claude"]\n\tpath = .claude\n\turl = ./fixture-origin\n',
    )
    git(top, "add", "--no-warn-embedded-repo", "--", ".gitmodules", ".claude")
    git(top, "commit", "-qm", "outer")
    expect(git(top, "ls-tree", "HEAD", "--", ".claude")).toBe(`160000 commit ${innerHead}\t.claude`)
    expect(git(top, "ls-files", "--cached", "--", ".claude/settings.local.json")).toBe("")

    const result = await cli(["setup", "--skip-ctx7"], nested())
    expect(result.code).toBe(0)
    const lines = result.stdout.split("\n")
    expect(lines[0]).toBe(DEFAULT)
    expect(lines[1]).toBe(
      `~ scope: ${file} enables HolyAgent but git tracks .claude itself, so it is not taken for your own uncommitted file; using user; --scope local targets it`,
    )
    expect(await readJson(userFile())).toMatchObject({ subagentPromptCacheTtl: "1h" })
    expect(await readJson(file)).toEqual(enabled)
  }, 30_000)

  test("a .claude inside another git repository never infers local", async () => {
    const target = await initRepo()
    await write(files().local, enabled)
    // Untracked in the outer repository: the nested repository's files are not in its index.
    await $`git init -q ${join(repo(), ".claude")}`.quiet()
    expect(await $`git -C ${repo()} ls-files --cached -- .claude/settings.local.json`.text()).toBe(
      "",
    )
    const result = await cli(["setup", "--skip-ctx7"], nested())
    expect(result.code).toBe(0)
    const lines = result.stdout.split("\n")
    expect(lines[0]).toBe(DEFAULT)
    expect(lines[1]).toBe(
      `~ scope: ${target.local} enables HolyAgent but .claude is inside another git repository, so it is not taken for your own uncommitted file; using user; --scope local targets it`,
    )
    expect(await readJson(target.user)).toMatchObject({ subagentPromptCacheTtl: "1h" })
  })

  test("an explicit false in the local file stops the search and uses user, saying so", async () => {
    const target = await initRepo()
    await write(files().local, disabled)
    await write(files().project, enabled)
    await write(files().user, enabled)
    const result = await cli(["setup", "--skip-ctx7"], nested())
    expect(result.code).toBe(0)
    const lines = result.stdout.split("\n")
    expect(lines[0]).toBe(DEFAULT)
    expect(lines[1]).toBe(
      `~ scope: holyagent@holyagent is set to false in ${target.local}, so HolyAgent is disabled for this project; using user`,
    )
    expect(result.stdout).not.toContain("--scope project targets it")
    expect(await readJson(target.local)).toEqual(disabled)
    expect(await readJson(target.project)).toEqual(enabled)
    expect(await readJson(target.user)).toMatchObject({ subagentPromptCacheTtl: "1h" })

    const doctored = await cli(["doctor"], nested())
    expect(doctored.stdout.split("\n")[0]).toBe("ok   scope: user (default)")
    expect(doctored.stdout.split("\n")[1]).toBe(lines[1])
  })

  test("--undo works on the inferred local scope", async () => {
    const target = await initRepo()
    await write(files().local, {})
    await cli(["setup", "--scope", "local", "--skip-ctx7"], nested())
    const undone = await cli(["setup", "--undo"], nested())
    expect(undone.code).toBe(0)
    expect(undone.stdout.split("\n")[0]).toContain("scope: local (inferred:")
    expect(undone.stdout).toContain(target.local)
    expect(await readJson(target.local)).toEqual({})
  })

  test("a local settings file that does not decode is an error naming it", async () => {
    const target = await initRepo()
    await mkdir(dirname(target.local), { recursive: true })
    await writeFile(target.local, "{ not json")
    const setupResult = await cli(["setup", "--skip-ctx7"], nested())
    expect(setupResult.code).toBe(1)
    expect(setupResult.stdout).toStartWith(`! scope: ${target.local} is not a JSON object`)
    const doctorResult = await cli(["doctor"], nested())
    expect(doctorResult.code).toBe(1)
    expect(doctorResult.stdout).toStartWith(`FAIL scope: ${target.local} is not a JSON object`)
    expect(await Bun.file(target.local).text()).toBe("{ not json")
  })

  describe.skipIf(process.platform === "win32")("symlinks", () => {
    test("a bare run with a symlinked .claude folder installs for the user and says the folder was not read", async () => {
      const target = await initRepo()
      const linked = join(home, "linked")
      await write(join(linked, "settings.local.json"), enabled)
      await write(join(linked, "settings.json"), enabled)
      await symlink(linked, join(repo(), ".claude"))
      const result = await cli(["setup", "--skip-ctx7"], nested())
      expect(result.code).toBe(0)
      const lines = result.stdout.split("\n")
      expect(lines[0]).toBe(DEFAULT)
      expect(lines[1]).toBe(`~ scope: ${target.local} is a symlink and was not read; using user`)
      expect(await readJson(target.user)).toMatchObject({ subagentPromptCacheTtl: "1h" })
      expect(await readJson(join(linked, "settings.local.json"))).toEqual(enabled)

      const doctored = await cli(["doctor"], nested())
      expect(doctored.stdout.split("\n")[0]).toBe("ok   scope: user (default)")
      expect(doctored.stdout).not.toContain("is a symlink; refusing")
    })

    test("a symlinked local file is not followed, and writing through it is still refused", async () => {
      const target = await initRepo()
      const victim = join(home, "victim.json")
      await write(victim, enabled)
      await mkdir(dirname(target.local), { recursive: true })
      await symlink(victim, target.local)
      const bare = await cli(["setup", "--skip-ctx7"], nested())
      expect(bare.code).toBe(0)
      expect(bare.stdout.split("\n")[0]).toBe(DEFAULT)
      expect(await exists(target.user)).toBe(true)

      const named = await cli(["setup", "--scope", "local", "--skip-ctx7"], nested())
      expect(named.code).toBe(1)
      expect(named.stdout).toContain("is a symlink; refusing to write through it")
      expect(await readJson(victim)).toEqual(enabled)
    })
  })

  describe.skipIf(process.platform === "win32")("the Pi packages follow the same scope", () => {
    /** A `pi` on PATH, so the dry run reaches the install lines; it is never run. */
    const withPi = async () => {
      const bin = join(home, "bin")
      await mkdir(bin, { recursive: true })
      await writeFile(join(bin, "pi"), "#!/bin/sh\nexit 0\n", { mode: 0o755 })
      return { HOLYAGENT_HOST: "pi", PATH: `${bin}:${process.env.PATH}` }
    }
    const piLines = async (extra: Record<string, string | undefined>) => {
      const result = await Effect.runPromise(
        run(["setup", "--dry-run", "--skip-ctx7"], {
          cwd: nested(),
          env: { HOME: home, CLAUDE_CONFIG_DIR: join(home, "claude"), ...extra },
          stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
        }),
      )
      return result.stdout.split("\n").filter((line) => line.includes("would install with pi "))
    }

    test("local scope installs with -l when the local file enables the plugin", async () => {
      await initRepo()
      await write(files().local, enabled)
      const lines = await piLines(await withPi())
      expect(lines.length).toBeGreaterThan(0)
      for (const line of lines) expect(line).toEndWith(" -l")
    })
  })
})

describe("holyagent setup and the compaction window earlier versions wrote", () => {
  const PLAIN = { claude: {} }
  const WINDOW = "modelSettings.claude-opus-5-5.autoCompactWindow"
  type Record = {
    files: { [file: string]: { keys: Array<{ path: Array<string>; value: unknown }> } }
  }
  const readRecord = async () => (await Bun.file(recordFile()).json()) as Record

  /** Whether the project file's record still names the window. */
  const recordsWindow = async () =>
    Object.values((await readRecord()).files).some(({ keys }) =>
      keys.some(({ path }) => path.join(".") === WINDOW),
    )

  /**
   * The state an earlier setup left: the project file holds the window, and the record says setup
   * added `recorded`. `effort` adds an `effortLevel` of the user's own to the model entry, which
   * otherwise holds only the window.
   */
  const seed = async (options: {
    readonly value?: unknown
    readonly recorded?: boolean
    readonly effort?: boolean
  }) => {
    await runSetup("project", { claude: {} })
    const written = await readJson(projectFile())
    const models = (written["modelSettings"] ?? {}) as { [model: string]: object }
    await write(projectFile(), {
      ...written,
      modelSettings: {
        ...models,
        "claude-opus-5-5": {
          ...models["claude-opus-5-5"],
          ...(options.effort === true ? { effortLevel: "high" } : {}),
          autoCompactWindow: options.value ?? 450000,
        },
      },
    })
    if (options.recorded !== false) {
      const record = await readRecord()
      for (const entry of Object.values(record.files))
        entry.keys.push({ path: WINDOW.split("."), value: 450000 })
      await Bun.write(recordFile(), JSON.stringify(record))
    }
  }

  test("removes the recorded unchanged 450000, drops the model entry it leaves empty and updates the record", async () => {
    await seed({})
    const report = await runSetup("project", PLAIN)
    expect(report.lines).toContain(
      `- ${WINDOW}: removed 450000 (the top-level autoCompactWindow applies)`,
    )
    expect(report.lines.at(-1)).toBe("removed 1")
    expect(await readJson(projectFile())).not.toHaveProperty("modelSettings")
    expect(await recordsWindow()).toBe(false)
    // A second run has nothing left to retire.
    expect((await runSetup("project", PLAIN)).lines.at(-1)).toBe("no changes")
  })

  test("keeps a recorded window the user changed, says so, and stops tracking it", async () => {
    await seed({ value: 300000 })
    const report = await runSetup("project", PLAIN)
    expect(report.lines).toContain(
      `~ ${WINDOW}: kept 300000 (setup added 450000 earlier and no longer writes it)`,
    )
    expect(report.lines.at(-1)).toBe("no changes")
    expect((await readJson(projectFile()))["modelSettings"]).toEqual({
      "claude-opus-5-5": { autoCompactWindow: 300000 },
    })
    expect(await recordsWindow()).toBe(false)
    // Now the user's own: later runs and --undo leave it alone, without a line about it.
    expect((await runSetup("project", PLAIN)).lines.some((line) => line.includes(WINDOW))).toBe(
      false,
    )
  })

  test("a window setup did not record adding is the user's own and stays without a line, 450000 included", async () => {
    for (const value of [450000, 300000]) {
      await seed({ recorded: false, value })
      const report = await runSetup("project", PLAIN)
      expect(report.lines.some((line) => line.includes(WINDOW))).toBe(false)
      expect(report.lines.at(-1)).toBe("no changes")
      expect(JSON.stringify(await readJson(projectFile()))).toContain(String(value))
    }
  })

  test("a record that does not decode stops the retirement before anything is written", async () => {
    await seed({})
    await Bun.write(recordFile(), JSON.stringify({ files: {}, extra: 1 }))
    const before = await Bun.file(projectFile()).text()
    const report = await runSetup("project", PLAIN)
    expect(report.ok).toBe(false)
    expect(await Bun.file(projectFile()).text()).toBe(before)
  })
})

describe("compaction in the project's shared settings", () => {
  const WINDOW = 400000
  const OVERRIDE = '"97"'
  const note = (lines: ReadonlyArray<string>) =>
    lines.filter((line) => line.startsWith("~ compaction:"))
  const compactionKeys = (settings: Record<string, unknown>) => ({
    window: settings["autoCompactWindow"],
    percent: (settings["env"] as Record<string, unknown> | undefined)?.[
      "CLAUDE_AUTOCOMPACT_PCT_OVERRIDE"
    ],
  })
  const recordOf = async () =>
    (await Bun.file(recordFile()).json()) as {
      files: {
        [file: string]: { compaction?: string; keys: Array<{ path: Array<string> }> }
      }
    }
  const recordedFor = async (file: string) => (await recordOf()).files[resolve(file)]

  test("--scope project writes no compaction key without an answer, and says how to answer", async () => {
    const report = await runSetup("project")
    expect(report.ok).toBe(true)
    expect(compactionKeys(await readJson(projectFile()))).toEqual({
      window: undefined,
      percent: undefined,
    })
    expect(note(report.lines)).toHaveLength(1)
    expect(note(report.lines)[0]).toContain(`autoCompactWindow ${WINDOW}`)
    expect(note(report.lines)[0]).toContain("--compaction apply|keep")
    expect((await recordedFor(projectFile()))?.compaction).toBeUndefined()
    // The note is no missing key: the file is complete, so a second run has nothing to add.
    expect((await runSetup("project")).lines.at(-1)).toBe("no changes")
  })

  test("--compaction apply writes both keys and records them with the answer", async () => {
    const report = await runSetup("project", { claude: { ...APPLY_GIT, compaction: "apply" } })
    expect(report.lines).toContain(`+ autoCompactWindow: added ${WINDOW}`)
    expect(report.lines).toContain(`+ env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: added ${OVERRIDE}`)
    expect(note(report.lines)).toEqual([])
    expect(compactionKeys(await readJson(projectFile()))).toEqual({ window: WINDOW, percent: "97" })
    const recorded = await recordedFor(projectFile())
    expect(recorded?.compaction).toBe("apply")
    expect(recorded?.keys.map(({ path }) => path.join("."))).toContain("autoCompactWindow")
  })

  test("--compaction keep writes nothing, records the answer and stops the note", async () => {
    const kept = await runSetup("project", { claude: { compaction: "keep" } })
    expect(kept.lines).toContain(
      "= compaction: not written to the shared project settings; answer recorded",
    )
    expect(compactionKeys(await readJson(projectFile()))).toEqual({
      window: undefined,
      percent: undefined,
    })
    expect((await recordedFor(projectFile()))?.compaction).toBe("keep")
    expect(note((await runSetup("project")).lines)).toEqual([])
  })

  test("--undo removes the applied keys and the answer, and nothing the user set", async () => {
    await runSetup("project", { claude: { ...APPLY_GIT, compaction: "apply" } })
    await write(projectFile(), { ...(await readJson(projectFile())), theme: "dark" })
    const report = await runSetup("project", { undo: true })
    expect(report.lines).toContain(`- autoCompactWindow: removed ${WINDOW}`)
    expect(report.lines).toContain(`- env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: removed ${OVERRIDE}`)
    expect(await readJson(projectFile())).toEqual({ theme: "dark" })
    expect(await recordedFor(projectFile())).toBeUndefined()
  })

  test("the command line takes --compaction apply|keep and refuses another value", async () => {
    await $`git init -q ${repo()}`.quiet()
    const file = join(await realpath(repo()), ".claude", "settings.json")
    const bad = await cli(
      ["setup", "--scope", "project", "--skip-ctx7", "--compaction", "on"],
      nested(),
    )
    expect(bad.code).not.toBe(0)
    expect(bad.stderr).toContain("compaction")
    const none = await cli(["setup", "--scope", "project", "--skip-ctx7"], nested())
    expect(none.stdout).toContain("~ compaction:")
    expect(await readJson(file)).not.toHaveProperty("autoCompactWindow")
    const applied = await cli(
      ["setup", "--scope", "project", "--skip-ctx7", "--compaction", "apply"],
      nested(),
    )
    expect(applied.code).toBe(0)
    expect(await readJson(file)).toMatchObject({ autoCompactWindow: WINDOW })
  })
})

describe("the compaction answer in the user and local scopes", () => {
  const OVERRIDE = { autoCompactEnabled: false }
  const answerOf = async (file: string) =>
    (
      (await Bun.file(recordFile()).json()) as {
        files: { [file: string]: { compaction?: string } }
      }
    ).files[resolve(file)]?.compaction

  test("--compaction keep records the answer for the file, still writes the defaults and leaves the override", async () => {
    await write(userFile(), OVERRIDE)
    const report = await runSetup("user", { claude: { compaction: "keep" } })
    expect(report.lines).toContain(
      "= compaction: keeping a larger window than HolyAgent's; answer recorded",
    )
    expect(report.lines).toContain("+ autoCompactWindow: added 400000")
    expect(await readJson(userFile())).toMatchObject({ autoCompactEnabled: false })
    expect(await answerOf(userFile())).toBe("keep")
    // The report may still state the override once.
    expect(report.lines.filter((line) => line.includes("is overridden"))).toHaveLength(1)
  })
})
