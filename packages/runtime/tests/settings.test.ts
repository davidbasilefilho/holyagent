import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { existsSync } from "node:fs"
import * as filesystem from "node:fs/promises"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { RECORDED_INTEGRATIONS } from "@holyagent/core/config/integrations.ts"
import { Config, ConfigFile } from "@holyagent/core/config/schema.ts"
import {
  COLLAPSED_PREFIXES,
  setSetting,
  INTEGRATIONS,
  SETTING_GROUPS,
  SETTINGS,
  parseSettingValue,
  settingNamed,
} from "@holyagent/core/config/settings.ts"
import { $ } from "bun"
import { Effect, Schema } from "effect"
import type { AST } from "effect/SchemaAST"

import { AGENT_PROFILE } from "../src/cli/agent-commands.ts"
import { runWith } from "../src/cli/engine.ts"
import { run } from "../src/cli/program.ts"
import { publicOutput } from "../src/cli/public-output.ts"
import { SETTINGS_PERMISSION } from "../src/cli/settings.ts"
import type { CliSurface } from "../src/cli/types.ts"
import { decodeRecord } from "../src/toon.ts"

let home: string
let project: string
beforeEach(async () => {
  const base = await mkdtemp(join(tmpdir(), "holyagent-settings-"))
  home = join(base, "home")
  project = join(base, "project")
  await mkdir(home, { recursive: true })
  await mkdir(project, { recursive: true })
})
afterEach(() => rm(join(home, ".."), { recursive: true, force: true }))

const userFile = () => join(home, ".holyagent", "config.json")
const projectFile = () => join(project, ".holyagent", "config.json")

const write = async (path: string, value: unknown) => {
  await mkdir(join(path, ".."), { recursive: true })
  await writeFile(path, JSON.stringify(value))
}
const read = async (path: string) => JSON.parse(await readFile(path, "utf8")) as unknown

/** Runs one command line of a surface against the temporary home and project. */
const cli = async (
  surface: CliSurface,
  argv: ReadonlyArray<string>,
  env: Record<string, string> = {},
) => {
  const host = {
    cwd: project,
    env: { HOME: home, HOLYAGENT_HOME: home, ...env },
    stdin: Effect.succeed(""),
  }
  return Effect.runPromise(
    surface === "agent" ? runWith(argv, host, surface, AGENT_PROFILE) : run(argv, host, surface),
  )
}
/** The parts of the agent CLI's settings output that the tests read. */
interface SettingsOutput {
  readonly files: Record<string, string>
  readonly notes: ReadonlyArray<string>
  readonly error: { readonly hint: string }
  readonly groups: ReadonlyArray<{ readonly name: string }>
  readonly settings: ReadonlyArray<{
    readonly key: string
    readonly value: unknown
    readonly source: string
  }>
  readonly [key: string]: unknown
}
/** Runs one agent CLI command line as given and decodes its record. */
const unapproved = async (argv: ReadonlyArray<string>, env: Record<string, string> = {}) => {
  const result = await cli("agent", argv, env)
  return { ...result, data: decodeRecord(result.stdout) as SettingsOutput }
}
/** What an agent quotes as the user's approval of a change. */
const APPROVAL = "Yes, change it"
/** Runs one agent CLI command line; a `settings set` or `unset` carries the user's approval. */
const agent = (argv: ReadonlyArray<string>, env: Record<string, string> = {}) =>
  unapproved(
    argv[0] === "settings" && (argv[1] === "set" || argv[1] === "unset")
      ? [...argv, "--user-answer", APPROVAL]
      : argv,
    env,
  )

describe("the settings catalogue", () => {
  const leaves = (ast: AST, prefix: ReadonlyArray<string>): ReadonlyArray<string> =>
    ast._tag === "Objects" && ast.indexSignatures.length === 0
      ? ast.propertySignatures.flatMap((signature) =>
          leaves(signature.type, [...prefix, String(signature.name)]),
        )
      : [prefix.join(".")]

  test("has a key for every leaf of the config schema, so it cannot drift from it", () => {
    const keys = new Set(SETTINGS.map(({ path }) => path))
    const expected = leaves(ConfigFile.ast, []).filter((path) => path !== "vcs.api")
    // The routing evidence is one dataset, not a list of settings.
    const unlisted = expected.filter(
      (path) => !keys.has(path) && !path.startsWith("routing.evidence."),
    )
    expect(unlisted).toEqual([])
    expect(keys.has("telemetry.enable")).toBe(true)
    expect(keys.has("pi.routes.Worker.implementation.model")).toBe(true)
  })

  test("gives every key a description and one of the menus", () => {
    const groups = new Set(SETTING_GROUPS.map(({ name }) => name))
    for (const key of SETTINGS) {
      expect({ key: key.path, described: key.description !== "" }).toEqual({
        key: key.path,
        described: true,
      })
      expect(groups.has(key.group)).toBe(true)
    }
  })

  test("takes types and allowed values from the schema", () => {
    expect(settingNamed("telemetry.enable")?.type).toEqual({ kind: "boolean" })
    expect(settingNamed("pi.codemode.maxWorkers")?.type).toEqual({
      kind: "number",
      integer: true,
      min: 1,
      max: 16,
    })
    expect(settingNamed("pi.provider")?.type).toEqual({
      kind: "enum",
      values: ["kimi-coding-global", "openai-codex", "minimax", "zai", "opencode-go"],
    })
    expect(settingNamed("pi.providers")?.type).toEqual({
      kind: "list",
      values: ["kimi-coding-global", "openai-codex", "minimax", "zai", "opencode-go"],
    })
    expect(settingNamed("vcs.allowWords")?.type).toEqual({ kind: "list" })
    expect(settingNamed("routing.candidates")?.type).toEqual({ kind: "json" })
  })

  test("marks each integration's override of a shared setting and the user-only keys", () => {
    for (const integration of RECORDED_INTEGRATIONS) {
      expect(settingNamed(`${integration}.telemetry.enable`)?.overrides).toBe("telemetry.enable")
      expect(settingNamed(`${integration}.telemetry.autosync`)?.overrides).toBe(
        "telemetry.autosync",
      )
    }
    expect(settingNamed("telemetry.enable")?.overrides).toBeUndefined()
    expect(settingNamed("telemetry.autosync")?.userOnly).toBe(true)
    expect(settingNamed("pi.features.autoReview")?.userOnly).toBe(true)
    expect(settingNamed("pi.codemode.mode")?.userOnly).toBe(false)
  })

  test("telemetry.machineName is a plain string only the user decides, and no integration overrides it", () => {
    expect(settingNamed("telemetry.machineName")).toMatchObject({
      type: { kind: "string" },
      userOnly: true,
      group: "telemetry",
    })
    expect(settingNamed("telemetry.machineName")?.overrides).toBeUndefined()
    expect(settingNamed("telemetry.machineName")?.description).toContain("machine")
    for (const integration of INTEGRATIONS)
      expect(settingNamed(`${integration}.telemetry.machineName`)).toBeUndefined()
  })

  test("the new config sections decode with their defaults and refuse unknown keys", async () => {
    const config = await Effect.runPromise(Schema.decodeUnknownEffect(Config)({}))
    expect(config.telemetry).toEqual({ enable: true, autosync: false, syncInterval: 30 })
    expect(config.codex).toEqual({ enable: true })
    expect(config.claude).toEqual({ enable: true })
    expect(config.pi.telemetry).toBeUndefined()
    const strict = Schema.decodeUnknownEffect(ConfigFile, { onExcessProperty: "error" })
    // Codex is an integration of the settings, with the switch and the telemetry overrides alone:
    // any other key of its section is refused, not ignored.
    await expect(
      Effect.runPromise(strict({ codex: { telemetry: { enable: true } } })),
    ).resolves.toBeDefined()
    await expect(
      Effect.runPromise(strict({ codex: { telemetry: { machineName: "x" } } })),
    ).rejects.toThrow()
    await expect(Effect.runPromise(strict({ codex: { enable: false } }))).resolves.toBeDefined()
    await expect(Effect.runPromise(strict({ codex: { enable: "off" } }))).rejects.toThrow()
    await expect(Effect.runPromise(strict({ codex: { effort: "high" } }))).rejects.toThrow()
    await expect(Effect.runPromise(strict({ telemetry: { enable: "yes" } }))).rejects.toThrow()
    await expect(
      Effect.runPromise(strict({ telemetry: { machineName: "work laptop" } })),
    ).resolves.toBeDefined()
    await expect(
      Effect.runPromise(strict({ telemetry: { machineName: "bad\u001b[2Jname" } })),
    ).rejects.toThrow()
    await expect(
      Effect.runPromise(strict({ claude: { telemetry: { machineName: "x" } } })),
    ).rejects.toThrow()
    await expect(
      Effect.runPromise(strict({ claude: { telemetry: { enable: false } } })),
    ).resolves.toBeDefined()
  })
})

describe("settings list", () => {
  test("lists every group in the public CLI, with value, source and description", async () => {
    const { stdout, code } = await cli("public", ["settings", "list"])
    expect(code).toBe(0)
    for (const { name } of SETTING_GROUPS.filter((group) =>
      SETTINGS.some((key) => key.group === group.name),
    ))
      expect(stdout).toContain(`${name}: `)
    expect(stdout).toMatch(/telemetry\.enable\s+true\s+default/)
    expect(stdout).toMatch(/telemetry\.autosync\s+false\s+default/)
    expect(stdout).toContain("Record each hook and CLI run")
    // Many alike settings collapse to one line each.
    expect(stdout).not.toContain("pi.routes.root.model")
    expect(stdout).toContain(`${COLLAPSED_PREFIXES[0]}.*`)
  })

  test("ls is the same command, and a group or a prefix lists just its keys", async () => {
    const list = await cli("public", ["settings", "list", "telemetry"])
    const ls = await cli("public", ["settings", "ls", "telemetry"])
    expect(ls).toEqual(list)
    expect(ls.stdout).toContain("telemetry.enable")
    expect(ls.stdout).not.toContain("pi.enable")
    expect(ls.stdout).not.toContain("vcs.")
    const routes = await cli("public", ["settings", "ls", "pi.routes.root"])
    expect(routes.stdout).toContain("pi.routes.root.model")
    expect(routes.stdout).not.toContain("pi.routes.Worker")
    const claude = await cli("public", ["settings", "ls", "claude"])
    expect(claude.stdout).toContain("claude.telemetry.enable")
    expect(claude.stdout).not.toContain("pi.telemetry.enable")
  })

  test("a group that holds nothing is a usage error naming the groups", async () => {
    const result = await cli("public", ["settings", "ls", "nope"])
    expect(result.code).toBe(2)
    expect(result.stderr).toContain("No settings in nope")
    expect(result.stderr).toContain("telemetry")
  })

  test("the agent CLI returns TOON records, grouped and typed", async () => {
    const { data, code, stdout } = await agent(["settings", "ls", "telemetry"])
    expect(code).toBe(0)
    expect(stdout).toContain("settings[4]{group,key,value,source,description}:")
    expect(data["settings"]).toEqual([
      expect.objectContaining({
        group: "telemetry",
        key: "telemetry.enable",
        value: true,
        source: "default",
      }),
      expect.objectContaining({ key: "telemetry.autosync", value: false, source: "default" }),
      expect.objectContaining({ key: "telemetry.syncInterval", value: 30, source: "default" }),
      expect.objectContaining({ key: "telemetry.machineName", value: null, source: "default" }),
    ])
    expect(data["files"].user).toBe(userFile())
    const all = await agent(["settings", "list"])
    expect(all.data["collapsed"]).toEqual([
      expect.objectContaining({ prefix: "pi.routes", keys: expect.any(Number) }),
    ])
  })

  test("shows each value with where it comes from", async () => {
    await write(userFile(), { pi: { codemode: { maxWorkers: 6, mode: "on" } } })
    await write(projectFile(), { pi: { codemode: { maxWorkers: 8 } } })
    const { data } = await agent(["settings", "ls", "pi.codemode"])
    expect(data["settings"]).toEqual([
      expect.objectContaining({ key: "pi.codemode.mode", value: "on", source: "user" }),
      expect.objectContaining({ key: "pi.codemode.maxWorkers", value: 8, source: "project" }),
    ])
  })
})

describe("settings get", () => {
  test("shows the default, then the user's value, then the project's, with the source", async () => {
    const get = async () => (await agent(["settings", "get", "pi.codemode.maxWorkers"])).data
    expect(await get()).toMatchObject({
      value: 4,
      source: "default",
      default: 4,
      type: "integer 1 to 16",
    })
    await write(userFile(), { pi: { codemode: { maxWorkers: 6 } } })
    expect(await get()).toMatchObject({ value: 6, source: "user" })
    await write(projectFile(), { pi: { codemode: { maxWorkers: 8 } } })
    expect(await get()).toMatchObject({ value: 8, source: "project" })
  })

  test("an unknown key suggests close ones, and a group says it is not a setting", async () => {
    const unknown = await cli("public", ["settings", "get", "telemetry.enabled"])
    expect(unknown.code).toBe(2)
    expect(unknown.stderr).toContain("Unknown setting telemetry.enabled")
    expect(unknown.stderr).toContain("telemetry.enable")
    const group = await cli("public", ["settings", "get", "pi.routes"])
    expect(group.code).toBe(2)
    expect(group.stderr).toContain("is a group of settings")
    expect(group.stderr).toContain("settings list pi.routes")
  })

  test("a project file's telemetry is ignored: only the user decides it", async () => {
    await write(projectFile(), { telemetry: { enable: false, autosync: true } })
    const { data } = await agent(["settings", "get", "telemetry.enable"])
    expect(data).toMatchObject({ value: true, source: "default" })
    expect((await agent(["settings", "get", "telemetry.autosync"])).data).toMatchObject({
      value: false,
    })
  })

  test("a setting the user switched off for good stays off whatever the project says", async () => {
    await write(userFile(), { pi: { features: { computerUse: false } } })
    await write(projectFile(), { pi: { features: { computerUse: true } } })
    expect((await agent(["settings", "get", "pi.features.computerUse"])).data).toMatchObject({
      value: false,
      source: "user",
    })
  })
})

describe("an integration's override of a shared setting", () => {
  const effective = async (env: Record<string, string>, extra: ReadonlyArray<string> = []) =>
    (await agent(["settings", "get", "telemetry.enable", ...extra], env)).data

  test("wins over the shared value for the integration in use, and only for it", async () => {
    await write(userFile(), {
      telemetry: { enable: false },
      claude: { telemetry: { enable: true } },
    })
    expect(await effective({ HOLYAGENT_HOST: "claude" })).toMatchObject({
      value: true,
      source: "user, from claude.telemetry.enable",
      integration: "claude",
    })
    expect(await effective({ HOLYAGENT_HOST: "pi" })).toMatchObject({
      value: false,
      source: "user",
      integration: "pi",
    })
  })

  test("resolves for each integration from the host the command runs under, and --integration overrides it", async () => {
    await write(userFile(), {
      telemetry: { enable: true },
      pi: { telemetry: { enable: false } },
    })
    expect(await effective({ HOLYAGENT_HOST: "pi" })).toMatchObject({ value: false })
    expect(await effective({ HOLYAGENT_HOST: "claude" })).toMatchObject({ value: true })
    expect(await effective({ HOLYAGENT_HOST: "claude" }, ["--integration", "pi"])).toMatchObject({
      value: false,
      integration: "pi",
    })
    expect(await effective({}, ["--integration", "pi"])).toMatchObject({ value: false })
  })

  test("without an integration the shared value shows, with the overrides listed", async () => {
    await write(userFile(), {
      telemetry: { enable: true },
      claude: { telemetry: { enable: false } },
      pi: { telemetry: { enable: false } },
    })
    const data = await effective({})
    expect(data).toMatchObject({ value: true, overridden: "claude=false, pi=false" })
    expect(data["integration"]).toBeUndefined()
  })

  test("an unknown integration is refused", async () => {
    const result = await cli("public", [
      "settings",
      "get",
      "telemetry.enable",
      "--integration",
      "vim",
    ])
    expect(result.code).toBe(2)
    expect(result.stderr).toContain("Unknown integration vim")
  })

  test("the listing of an integration shows its override rows with their value or that they inherit", async () => {
    await write(userFile(), { claude: { telemetry: { enable: false } } })
    const { data } = await agent(["settings", "ls", "claude"], { HOLYAGENT_HOST: "claude" })
    expect(data["settings"]).toEqual([
      expect.objectContaining({ key: "claude.enable", value: true, source: "default" }),
      expect.objectContaining({ key: "claude.telemetry.enable", value: false, source: "user" }),
      expect.objectContaining({ key: "claude.telemetry.autosync", value: null, source: "default" }),
    ])
  })
})

describe("settings set and unset", () => {
  test("write the user file by default and report the value that now applies", async () => {
    const result = await agent(["settings", "set", "telemetry.autosync", "true"])
    expect(result.code).toBe(0)
    expect(result.data).toMatchObject({
      ok: true,
      key: "telemetry.autosync",
      scope: "user",
      value: true,
      effective: true,
      source: "user",
      changed: true,
    })
    expect(await read(userFile())).toEqual({ telemetry: { autosync: true } })
    expect((await agent(["settings", "get", "telemetry.autosync"])).data["value"]).toBe(true)
  })

  test("are refused for the agent CLI without the user's answer, and write nothing", async () => {
    await write(userFile(), { telemetry: { autosync: false } })
    for (const argv of [
      ["settings", "set", "telemetry.autosync", "true"],
      ["settings", "unset", "telemetry.autosync"],
    ])
      for (const answer of [[], ["--user-answer", "   "]]) {
        const refused = await unapproved([...argv, ...answer])
        expect({ argv, answer, code: refused.code }).toEqual({ argv, answer, code: 2 })
        expect(refused.data.error.hint).toContain("--user-answer")
      }
    expect(await read(userFile())).toEqual({ telemetry: { autosync: false } })
  })

  test("show the user's answer in the result of a change the agent CLI makes", async () => {
    const set = await unapproved([
      "settings",
      "set",
      "telemetry.autosync",
      "true",
      "--user-answer",
      "  Yes, turn it on  ",
    ])
    expect(set).toMatchObject({ code: 0, data: { userAnswer: "Yes, turn it on", changed: true } })
    const unset = await unapproved([
      "settings",
      "unset",
      "telemetry.autosync",
      "--user-answer=Yes, remove it",
    ])
    expect(unset).toMatchObject({ code: 0, data: { userAnswer: "Yes, remove it", changed: true } })
  })

  test("need no answer for a dry run, which writes nothing", async () => {
    const preview = await cli("agent", ["settings", "set", "claude.enable", "false", "--dry-run"])
    expect(preview.code).toBe(0)
    expect(preview.stdout).toContain("dry run")
    expect(preview.stdout).not.toContain("--user-answer")
    expect(existsSync(userFile())).toBe(false)
  })

  test("leave a person at the public CLI unblocked, and show an answer when one is given", async () => {
    const set = await cli("public", ["settings", "set", "telemetry.autosync", "true"])
    expect(set.code).toBe(0)
    expect(set.stdout).not.toContain("user answer")
    expect(await read(userFile())).toEqual({ telemetry: { autosync: true } })
    const unset = await cli("public", [
      "settings",
      "unset",
      "telemetry.autosync",
      "--user-answer",
      "Yes, remove it",
    ])
    expect(unset.code).toBe(0)
    expect(unset.stdout).toContain("user answer: Yes, remove it")
  })

  test("take true and false for every boolean setting, and on, off, yes and no as aliases of them", async () => {
    const booleans = SETTINGS.filter(({ type }) => type.kind === "boolean")
    // The settings that 0.4.5 and 0.5.0 list as booleans, the integration switches among them.
    expect(booleans.map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        "telemetry.enable",
        "telemetry.autosync",
        "claude.enable",
        "pi.enable",
        "codex.enable",
        "pi.t3.worktrees",
        "pi.features.justBash",
      ]),
    )
    const words = [
      ["true", true],
      ["false", false],
      ["on", true],
      ["off", false],
      ["yes", true],
      ["no", false],
      [" TRUE ", true],
      ["Off", false],
    ] as const
    for (const key of booleans)
      for (const [word, value] of words)
        expect({
          key: key.path,
          word,
          value: await Effect.runPromise(parseSettingValue(key, word)),
        }).toEqual({
          key: key.path,
          word,
          value,
        })
  })

  test("write a boolean given as an alias, and report it as true or false", async () => {
    for (const [word, value] of [
      ["on", true],
      ["off", false],
      ["yes", true],
      ["no", false],
    ] as const) {
      const result = await agent(["settings", "set", "pi.features.justBash", word])
      expect({ word, code: result.code }).toEqual({ word, code: 0 })
      expect(result.data).toMatchObject({ key: "pi.features.justBash", value, effective: value })
      expect(await read(userFile())).toEqual({ pi: { features: { justBash: value } } })
    }
    const text = await cli("public", ["settings", "set", "telemetry.autosync", "on"])
    expect(text.stdout).toContain(`+ telemetry.autosync = true (user file: ${userFile()})`)
    expect(text.stdout).not.toMatch(/\b(on|off)\b/)
  })

  test("name true and false, and not on or off, as the values of a boolean setting", async () => {
    const refused = await cli("public", ["settings", "set", "claude.enable", "maybe"])
    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain("claude.enable takes true or false.")
    expect(refused.stderr).not.toMatch(/\b(on|off|yes|no)\b/)
    for (const path of ["claude.enable", "pi.enable", "codex.enable"]) {
      const description = settingNamed(path)?.description ?? ""
      expect({ path, text: description }).toEqual({
        path,
        text: expect.stringContaining("true or false"),
      })
      expect(description).not.toMatch(/\b(on|off)\b/)
    }
    const help = await cli("public", ["settings", "help"])
    expect(help.stdout).toContain(
      "Whether the Pi integration is enabled (true or false); false takes back what its setup recorded",
    )
    expect(help.stdout).toMatch(/pi\.features\.web\s+provider \| pi-web-kit \| false/)
    expect(help.stdout).not.toContain("integration is on;")
  })

  test("telemetry.syncInterval is listed at 30, set to a period the schedulers repeat and refused as any other", async () => {
    expect(settingNamed("telemetry.syncInterval")).toMatchObject({ userOnly: true })
    expect(settingNamed("telemetry.syncInterval")?.overrides).toBeUndefined()
    for (const integration of INTEGRATIONS)
      expect(settingNamed(`${integration}.telemetry.syncInterval`)).toBeUndefined()
    const listed = await agent(["settings", "ls", "telemetry"])
    expect(listed.data["settings"]).toContainEqual(
      expect.objectContaining({ key: "telemetry.syncInterval", value: 30, source: "default" }),
    )
    const set = await agent(["settings", "set", "telemetry.syncInterval", "15"])
    expect(set.code).toBe(0)
    expect(await read(userFile())).toEqual({ telemetry: { syncInterval: 15 } })
    expect((await agent(["settings", "get", "telemetry.syncInterval"])).data).toMatchObject({
      value: 15,
      source: "user",
    })
    // A period whose cron pattern fires unevenly or expands past a Windows task's 48 triggers is
    // refused, so what is stored is always something the scheduler accepts.
    for (const bad of ["0", "7", "45", "90", "1441", "1.5", "often", ""]) {
      const refused = await cli("public", ["settings", "set", "telemetry.syncInterval", bad])
      expect({ bad, code: refused.code }).toEqual({ bad, code: 2 })
    }
    expect(await read(userFile())).toEqual({ telemetry: { syncInterval: 15 } })
    const project = await cli("public", [
      "settings",
      "set",
      "--scope",
      "project",
      "telemetry.syncInterval",
      "60",
    ])
    expect(project.code).toBe(3)
  })

  test("telemetry.machineName is listed unset, set as a plain name and refused as anything else", async () => {
    const listed = await agent(["settings", "ls", "telemetry"])
    expect(listed.data["settings"]).toContainEqual(
      expect.objectContaining({ key: "telemetry.machineName", source: "default" }),
    )
    const set = await agent(["settings", "set", "telemetry.machineName", "work laptop"])
    expect(set.code).toBe(0)
    expect(await read(userFile())).toEqual({ telemetry: { machineName: "work laptop" } })
    expect((await agent(["settings", "get", "telemetry.machineName"])).data).toMatchObject({
      value: "work laptop",
      source: "user",
    })
    // A name is shared through the telemetry remote, so one that looks like a key is refused too.
    for (const bad of [
      "",
      " leading",
      "a".repeat(41),
      "line\nbreak",
      "semi;colon",
      "sk-live-0123456789abcdef",
      "ghp_abcdefghijklmnop",
      "a".repeat(30),
    ]) {
      const refused = await cli("public", ["settings", "set", "telemetry.machineName", bad])
      expect({ bad, code: refused.code }).toEqual({ bad, code: 2 })
    }
    expect(await read(userFile())).toEqual({ telemetry: { machineName: "work laptop" } })
    const project = await cli("public", [
      "settings",
      "set",
      "--scope",
      "project",
      "telemetry.machineName",
      "x",
    ])
    expect(project.code).toBe(3)
    expect(project.stderr).toContain("read from the user's config alone")
  })

  test("releaseChannel is listed unset, set as latest, dev or an exact version, refused as anything else, and only the user decides it", async () => {
    expect(settingNamed("releaseChannel")).toMatchObject({
      type: { kind: "string" },
      userOnly: true,
      group: "general",
    })
    const listed = await agent(["settings", "ls"])
    expect(listed.data["settings"]).toContainEqual(
      expect.objectContaining({ key: "releaseChannel", source: "default" }),
    )
    for (const good of ["latest", "dev", "0.5.0", "0.5.1-dev.20261212.ab12cd3"]) {
      const set = await agent(["settings", "set", "releaseChannel", good])
      expect({ good, code: set.code }).toEqual({ good, code: 0 })
      expect(await read(userFile())).toEqual({ releaseChannel: good })
    }
    // The value goes into a command a cloud environment runs as root: nothing a shell reads as
    // more than a word, and no range or tag but the two.
    for (const bad of [
      "",
      "next",
      "^0.5.0",
      "0.5",
      "v0.5.0",
      "0.5.0;rm -rf ~",
      "$(id)",
      "0.5.0 x",
    ]) {
      const refused = await cli("public", ["settings", "set", "releaseChannel", bad])
      expect({ bad, code: refused.code }).toEqual({ bad, code: 2 })
    }
    expect(await read(userFile())).toEqual({ releaseChannel: "0.5.1-dev.20261212.ab12cd3" })
    const project = await cli("public", [
      "settings",
      "set",
      "--scope",
      "project",
      "releaseChannel",
      "dev",
    ])
    expect(project.code).toBe(3)
    expect(project.stderr).toContain("read from the user's config alone")
  })

  test("keep the other keys of the file and leave no temporary file", async () => {
    await write(userFile(), { vcs: { allowWords: ["a"] }, pi: { codemode: { mode: "on" } } })
    await agent(["settings", "set", "pi.codemode.maxWorkers", "7"])
    expect(await read(userFile())).toEqual({
      vcs: { allowWords: ["a"] },
      pi: { codemode: { mode: "on", maxWorkers: 7 } },
    })
    expect(await readdir(join(home, ".holyagent"))).toEqual(["config.json"])
  })

  test("read lists as comma-separated words or JSON, and enums and numbers by their type", async () => {
    await agent(["settings", "set", "vcs.allowWords", "alpha, beta"])
    await agent(["settings", "set", "pi.providers", '["openai-codex","zai"]'])
    await agent(["settings", "set", "pi.provider", "zai"])
    expect(await read(userFile())).toEqual({
      vcs: { allowWords: ["alpha", "beta"] },
      pi: { providers: ["openai-codex", "zai"], provider: "zai" },
    })
  })

  test("--scope project writes the project's file", async () => {
    const result = await agent([
      "settings",
      "set",
      "--scope",
      "project",
      "pi.codemode.maxWorkers",
      "9",
    ])
    expect(result.data).toMatchObject({
      scope: "project",
      file: projectFile(),
      effective: 9,
      source: "project",
    })
    expect(await read(projectFile())).toEqual({ pi: { codemode: { maxWorkers: 9 } } })
    expect(existsSync(userFile())).toBe(false)
  })

  test("refuse a value the schema rejects, and write nothing", async () => {
    for (const [key, value, message] of [
      ["pi.codemode.maxWorkers", "99", "whole number from 1 to 16"],
      ["pi.codemode.maxWorkers", "2.5", "whole number"],
      ["telemetry.enable", "maybe", "telemetry.enable takes true or false."],
      ["pi.provider", "gpt", "one of kimi-coding-global"],
      ["pi.providers", "zai,nope", "comma-separated list of"],
      ["routing.candidates", "{oops", "JSON"],
    ] as const) {
      const result = await cli("public", ["settings", "set", key, value])
      expect({ key, code: result.code }).toEqual({ key, code: 2 })
      expect(result.stderr).toContain(message)
    }
    // What parses but fails the schema's own check is refused before the write too.
    const model = await cli("public", ["settings", "set", "pi.routes.root.model", "bad id"])
    expect(model.code).toBe(2)
    expect(model.stderr).toContain("cannot take that value")
    expect(model.stderr).toContain("Nothing was written")
    // A value that is valid alone but breaks the file as a whole: routing needs its other keys.
    const routing = await cli("public", ["settings", "set", "routing.maxAgeDays", "30"])
    expect(routing.code).toBe(2)
    expect(existsSync(userFile())).toBe(false)
  })

  test("refuse an unknown key and a group", async () => {
    expect((await cli("public", ["settings", "set", "pi.nope", "1"])).code).toBe(2)
    expect((await cli("public", ["settings", "set", "pi", "1"])).code).toBe(2)
    expect((await cli("public", ["settings", "unset", "vcs"])).code).toBe(2)
  })

  test("refuse to change a file that is not a valid config, and leave it as it was", async () => {
    await mkdir(join(home, ".holyagent"), { recursive: true })
    await writeFile(userFile(), '{"pi": {"surprise": 1}}')
    const result = await cli("public", ["settings", "set", "telemetry.enable", "false"])
    expect(result.code).toBe(4)
    expect(result.stderr).toContain("surprise")
    expect(await readFile(userFile(), "utf8")).toBe('{"pi": {"surprise": 1}}')
  })

  test("refuse --scope project for a setting only the user decides, with a hint", async () => {
    for (const key of ["telemetry.enable", "claude.telemetry.autosync", "pi.features.autoReview"]) {
      const result = await cli("public", ["settings", "set", "--scope", "project", key, "true"])
      expect({ key, code: result.code }).toEqual({ key, code: 3 })
      expect(result.stderr).toContain("read from the user's config alone")
      expect(result.stderr).toContain("Leave out --scope project")
    }
    expect(existsSync(projectFile())).toBe(false)
  })

  test("refuse --scope project to turn on what the user file switched off for good, and accept the off value", async () => {
    await write(userFile(), { pi: { features: { computerUse: false } } })
    const on = await cli("public", [
      "settings",
      "set",
      "--scope",
      "project",
      "pi.features.computerUse",
      "true",
    ])
    expect(on.code).toBe(3)
    expect(on.stderr).toContain("switched off for good")
    expect(existsSync(projectFile())).toBe(false)
    const off = await cli("public", [
      "settings",
      "set",
      "--scope",
      "project",
      "pi.features.computerUse",
      "false",
    ])
    expect(off.code).toBe(0)
    expect(await read(projectFile())).toEqual({ pi: { features: { computerUse: false } } })
  })

  test("say when a lower layer or an override keeps the value from applying", async () => {
    await write(userFile(), { claude: { telemetry: { enable: true } } })
    const result = await agent(["settings", "set", "telemetry.enable", "false"], {
      HOLYAGENT_HOST: "claude",
    })
    expect(result.data).toMatchObject({
      value: false,
      effective: true,
      source: "user, from claude.telemetry.enable",
    })
    expect(result.data["notes"][0]).toContain("The value that applies is true")
    await write(projectFile(), { pi: { codemode: { maxWorkers: 3 } } })
    const shadowed = await agent(["settings", "set", "pi.codemode.maxWorkers", "5"])
    expect(shadowed.data["notes"][0]).toContain("project")
  })

  test("a repeated set changes nothing, and unset removes the key and the sections it empties", async () => {
    await agent(["settings", "set", "claude.telemetry.enable", "false"])
    const again = await agent(["settings", "set", "claude.telemetry.enable", "false"])
    expect(again.data).toMatchObject({ changed: false })
    await write(userFile(), {
      vcs: { allowWords: ["a"] },
      claude: { telemetry: { enable: false } },
    })
    const removed = await agent(["settings", "unset", "claude.telemetry.enable"])
    expect(removed.data).toMatchObject({ action: "unset", changed: true, effective: null })
    expect(await read(userFile())).toEqual({ vcs: { allowWords: ["a"] } })
    const none = await agent(["settings", "unset", "claude.telemetry.enable"])
    expect(none.data).toMatchObject({ changed: false })
  })

  test("an unset of a key the file does not hold leaves the file byte for byte, in its order", async () => {
    const text = `${JSON.stringify(
      {
        vcs: { allowWords: ["a"] },
        claude: { telemetry: { autosync: true } },
        telemetry: { enable: false },
        pi: {},
      },
      null,
      2,
    )}\n`
    await mkdir(join(home, ".holyagent"), { recursive: true })
    await writeFile(userFile(), text)
    for (const key of ["claude.telemetry.enable", "pi.telemetry.enable", "pi.codemode.mode"]) {
      const result = await agent(["settings", "unset", key])
      expect({ key, changed: result.data["changed"] }).toEqual({ key, changed: false })
      expect(result.data["notes"]).toContain("The file did not hold this setting.")
      expect(await readFile(userFile(), "utf8")).toBe(text)
    }
    // Removing a key that is there keeps the order of the others and drops the section it empties.
    await agent(["settings", "unset", "claude.telemetry.autosync"])
    expect(Object.keys((await read(userFile())) as object)).toEqual(["vcs", "telemetry", "pi"])
  })

  test("a change made to the file while a setting is written is read again and kept", async () => {
    await write(userFile(), { vcs: { allowWords: ["a"] } })
    const original = filesystem.writeFile
    let raced = false
    const spy = spyOn(filesystem, "writeFile").mockImplementation((async (
      ...args: Parameters<typeof filesystem.writeFile>
    ) => {
      // The temporary file is written after the setting's file was read: an editor saves it now.
      if (!raced && typeof args[0] === "string" && args[0].endsWith(".tmp")) {
        raced = true
        await original(userFile(), JSON.stringify({ vcs: { allowWords: ["a"], stateBranch: "x" } }))
      }
      return original(...args)
    }) as typeof filesystem.writeFile)
    try {
      const key = settingNamed("telemetry.autosync")
      if (key === undefined) throw new Error("no key")
      const change = await Effect.runPromise(
        setSetting({ env: { HOLYAGENT_HOME: home }, root: undefined }, "user", key, true),
      )
      expect(change.changed).toBe(true)
    } finally {
      spy.mockRestore()
    }
    expect(raced).toBe(true)
    expect(await read(userFile())).toEqual({
      vcs: { allowWords: ["a"], stateBranch: "x" },
      telemetry: { autosync: true },
    })
    expect((await readdir(join(home, ".holyagent"))).toSorted()).toEqual(["config.json"])
  })

  test("--scope project is refused at user-only keys for unset as well", async () => {
    const result = await cli("public", [
      "settings",
      "unset",
      "--scope",
      "project",
      "telemetry.enable",
    ])
    expect(result.code).toBe(3)
  })
})

describe("pi.features.web, whose disabled state is the boolean false", () => {
  test("is typed as its words and false", () => {
    expect(settingNamed("pi.features.web")?.type).toEqual({
      kind: "enum",
      values: ["provider", "pi-web-kit"],
      orFalse: true,
    })
    expect(settingNamed("pi.features.web")?.description).toContain("false")
    expect(settingNamed("pi.features.web")?.description).not.toMatch(/\boff\b/)
  })

  test("is written as the boolean false, from false and from the 0.4.5 word off and its aliases", async () => {
    for (const word of ["false", "off", "no", "OFF"]) {
      const result = await agent(["settings", "set", "pi.features.web", word])
      expect({ word, code: result.code }).toEqual({ word, code: 0 })
      expect(result.data).toMatchObject({ key: "pi.features.web", value: false, effective: false })
      expect(await read(userFile())).toEqual({ pi: { features: { web: false } } })
      await rm(userFile())
    }
    const named = await agent(["settings", "set", "pi.features.web", "pi-web-kit"])
    expect(named.data).toMatchObject({ value: "pi-web-kit" })
    expect(await read(userFile())).toEqual({ pi: { features: { web: "pi-web-kit" } } })
  })

  test("refuses true and anything else, naming the words it takes", async () => {
    for (const word of ["true", "on", "maybe"]) {
      const result = await cli("public", ["settings", "set", "pi.features.web", word])
      expect({ word, code: result.code }).toEqual({ word, code: 2 })
      expect(result.stderr).toContain("one of provider, pi-web-kit, false")
    }
    expect(existsSync(userFile())).toBe(false)
  })

  test('reads the "off" of a 0.4.5 file as false, and it stays final over a project', async () => {
    await write(userFile(), { pi: { features: { web: "off" } } })
    await write(projectFile(), { pi: { features: { web: "provider" } } })
    expect((await agent(["settings", "get", "pi.features.web"])).data).toMatchObject({
      value: false,
      source: "user",
    })
    const on = await cli("public", [
      "settings",
      "set",
      "--scope",
      "project",
      "pi.features.web",
      "provider",
    ])
    expect(on.code).toBe(3)
    expect(on.stderr).toContain("switched off for good")
    const off = await cli("public", [
      "settings",
      "set",
      "--scope",
      "project",
      "pi.features.web",
      "off",
    ])
    expect(off.code).toBe(0)
    expect(await read(projectFile())).toEqual({ pi: { features: { web: false } } })
  })
})

describe("the agent CLI", () => {
  test("can set any key: capability switches, the user-only and the telemetry keys included", async () => {
    for (const [key, value] of [
      ["pi.features.browserUse", "true"],
      ["pi.features.autoReview", "true"],
      ["pi.t3.deviceAccess", "false"],
      ["telemetry.enable", "false"],
      ["claude.telemetry.autosync", "true"],
    ] as const) {
      const result = await agent(["settings", "set", key, value])
      expect({ key, code: result.code, ok: result.data["ok"] }).toEqual({ key, code: 0, ok: true })
    }
    expect(await read(userFile())).toEqual({
      pi: { features: { browserUse: true, autoReview: true }, t3: { deviceAccess: false } },
      telemetry: { enable: false },
      claude: { telemetry: { autosync: true } },
    })
  })

  test("still follows the precedence rules: a project value for a user-only key is refused", async () => {
    const result = await agent([
      "settings",
      "set",
      "--scope",
      "project",
      "telemetry.enable",
      "false",
    ])
    expect(result.code).toBe(3)
    expect(result.data["error"]).toMatchObject({ tag: "SettingRefused" })
    expect(result.data["error"].hint).toContain("Leave out --scope project")
  })

  test("carries the user-permission rule in its help, its command help and the result of a change", async () => {
    const help = await agent(["settings", "help"])
    expect(help.code).toBe(0)
    expect(help.data["rules"]).toContain(SETTINGS_PERMISSION)
    expect(help.data["groups"].map(({ name }: { name: string }) => name)).toEqual([
      "general",
      "telemetry",
      "claude",
      "pi",
      "codex",
      "agy",
      "vcs",
      "intents",
      "council",
      "routing",
    ])
    expect(help.data["settings"].length).toBeGreaterThan(30)
    for (const command of ["set", "unset"]) {
      const text = (await agent(["settings", command, "--help"])).stdout
      expect(text).toContain(SETTINGS_PERMISSION)
    }
    const set = await agent(["settings", "set", "telemetry.autosync", "true"])
    expect(set.data["notes"]).toContain(SETTINGS_PERMISSION)
    expect((await agent(["settings"])).data["note"]).toBe(SETTINGS_PERMISSION)
    expect(SETTINGS_PERMISSION).toContain("permission")
  })

  test("get, list and help work without any permission note in their result", async () => {
    const get = await agent(["settings", "get", "telemetry.enable"])
    expect(get.code).toBe(0)
    expect(JSON.stringify(get.data)).not.toContain(SETTINGS_PERMISSION)
  })

  test("is reachable under each integration's host", async () => {
    for (const host of ["claude", "pi"]) {
      const result = await agent(["settings", "get", "telemetry.enable"], { HOLYAGENT_HOST: host })
      expect({ host, code: result.code, integration: result.data["integration"] }).toEqual({
        host,
        code: 0,
        integration: host,
      })
    }
  })
})

describe("each integration's entry", () => {
  const entry = async (path: string, args: ReadonlyArray<string>) => {
    const result =
      await $`${process.execPath} --no-env-file ${new URL(path, import.meta.url).pathname} ${args}`
        .cwd(project)
        .env({
          PATH: process.env.PATH ?? "",
          HOME: home,
          USERPROFILE: home,
          HOLYAGENT_HOME: home,
          HOLYAGENT_TELEMETRY: "off",
        })
        .quiet()
        .nothrow()
    return {
      code: result.exitCode,
      data: decodeRecord(result.stdout.toString()) as SettingsOutput,
    }
  }

  test("the Claude and Pi agent CLIs run settings and resolve their own override", async () => {
    await write(userFile(), {
      telemetry: { enable: true },
      claude: { telemetry: { enable: false } },
      pi: { telemetry: { enable: false, autosync: true } },
    })
    const claude = await entry("../src/cli/agent-main.ts", [
      "settings",
      "get",
      "telemetry.autosync",
    ])
    expect(claude).toMatchObject({ code: 0, data: { integration: "claude", value: false } })
    const pi = await entry("../src/hooks/pi-agent-entry.ts", [
      "settings",
      "get",
      "telemetry.autosync",
    ])
    expect(pi).toMatchObject({ code: 0, data: { integration: "pi", value: true } })
    const enabled = await entry("../src/hooks/pi-agent-entry.ts", [
      "settings",
      "get",
      "telemetry.enable",
    ])
    expect(enabled.data).toMatchObject({ value: false, source: "user, from pi.telemetry.enable" })
    const listed = await entry("../src/hooks/pi-agent-entry.ts", ["settings", "ls", "pi.telemetry"])
    expect(listed.data["settings"]).toHaveLength(2)
  })
})

describe("the public CLI", () => {
  test("prints readable plain text where it is not a colour terminal", async () => {
    const { stdout, code } = await cli("public", ["settings", "get", "telemetry.enable"])
    expect(code).toBe(0)
    expect(stdout).toContain("telemetry.enable = true")
    expect(stdout).toContain("source:      default")
    expect(stdout).toContain("only the user file decides this setting")
    expect(stdout).not.toContain("\u001b[")
  })

  test("set and unset print one line and the value now in force", async () => {
    const set = await cli("public", ["settings", "set", "telemetry.enable", "off"])
    expect(set.stdout).toContain(`+ telemetry.enable = false (user file: ${userFile()})`)
    expect(set.stdout).toContain("now: false (user)")
    const unset = await cli("public", ["settings", "unset", "telemetry.enable"])
    expect(unset.stdout).toContain("- telemetry.enable removed from the user file")
    expect(unset.stdout).toContain("now: true (default)")
  })

  test("help explains the commands, the rules and every group and key", async () => {
    const { stdout, code, stderr } = await cli("public", ["settings", "help"])
    expect(stderr).toBe("")
    expect(code).toBe(0)
    for (const text of [
      "settings list|ls",
      "settings set",
      "Groups:",
      "telemetry.autosync",
      "pi.routes",
    ])
      expect(stdout).toContain(text)
    expect(stdout).not.toContain(SETTINGS_PERMISSION)
  })

  test("is listed in the installer's help", async () => {
    expect((await cli("public", ["--help"])).stdout).toContain("settings  Read and change")
  })

  const terminal = { stdin: true, stdout: true }

  test("hands the terminal toned lines, and the text stays plain under --no-tui, NO_COLOR or a pipe", async () => {
    const result = await cli("public", ["settings", "ls", "telemetry"])
    // The lines carry the tones the colour presentation paints; the plain text is their text.
    expect(result.presented?.map(({ tone }) => tone)).toEqual(
      expect.arrayContaining(["heading", "argument", "hint"]),
    )
    expect(`${result.presented?.map(({ text }) => text).join("\n")}\n`).toBe(result.stdout)
    expect(result.stdout).not.toContain("\u001b[")
    for (const [argv, env, tty] of [
      [["settings", "ls", "--no-tui"], { FORCE_COLOR: "1" }, true],
      [["settings", "ls"], { NO_COLOR: "1" }, true],
      [["settings", "ls"], { FORCE_COLOR: "1" }, false],
    ] as const) {
      const presentation = publicOutput(argv, { ...env, TERM: "xterm-256color" }, terminal, 100)
      expect(await Effect.runPromise(presentation(result.stdout, "stdout", tty, result))).toBe(
        result.stdout,
      )
    }
  })
})

describe("text from a config file", () => {
  test("never reaches the terminal as a control character in settings get and list", async () => {
    const escape = "\u001b"
    await write(projectFile(), {
      vcs: { allowWords: [`red${escape}[31m`, `title${escape}]0;pwned\u0007`, "bidi\u202eflip"] },
    })
    for (const argv of [
      ["settings", "get", "vcs.allowWords"],
      ["settings", "list", "vcs"],
    ]) {
      const result = await cli("public", argv)
      expect({ argv, code: result.code }).toEqual({ argv, code: 0 })
      expect(result.stdout.replaceAll("\n", "")).not.toMatch(/[\p{Cc}\p{Cf}]/u)
      expect(result.stdout).toContain("\\u{1b}[31m")
      // A list cuts long values short; the whole value is in `get`.
      if (argv[1] === "get") expect(result.stdout).toContain("\\u{202e}")
    }
  })
})

describe("the off marker of an older `telemetry off`", () => {
  const marker = () => join(home, ".claude", "plugins", "data", "holyagent", "telemetry", "off")
  const setMarker = async () => {
    await mkdir(join(marker(), ".."), { recursive: true })
    await writeFile(marker(), "")
  }

  test("reads as telemetry.enable false in settings get and list, with the marker as its source", async () => {
    await setMarker()
    const get = await agent(["settings", "get", "telemetry.enable"])
    expect(get.data).toMatchObject({ value: false })
    expect(get.data["source"]).toContain(marker())
    const listed = await agent(["settings", "list", "telemetry"])
    const row = listed.data["settings"].find(({ key }) => key === "telemetry.enable")
    expect(row?.value).toBe(false)
    expect(row?.source).toContain(marker())
    expect((await cli("public", ["settings", "get", "telemetry.enable"])).stdout).toContain(
      "telemetry.enable = false",
    )
  })

  test("settings set telemetry.enable true removes it, and false leaves it", async () => {
    await setMarker()
    await agent(["settings", "set", "telemetry.enable", "false"])
    expect(existsSync(marker())).toBe(true)
    const set = await agent(["settings", "set", "telemetry.enable", "true"])
    expect(set.data).toMatchObject({ effective: true })
    expect(existsSync(marker())).toBe(false)
    expect((await agent(["settings", "get", "telemetry.enable"])).data).toMatchObject({
      value: true,
      source: "user",
    })
  })
})

describe("telemetry on and off, which change telemetry.enable", () => {
  test("are refused for the agent CLI without the user's answer, and change nothing", async () => {
    for (const command of ["off", "on"])
      for (const answer of [[], ["--user-answer", "   "]]) {
        const refused = await unapproved(["telemetry", command, ...answer])
        expect({ command, answer, code: refused.code }).toEqual({ command, answer, code: 2 })
        expect(refused.data.error.hint).toContain("--user-answer")
      }
    expect(existsSync(userFile())).toBe(false)
  })

  test("show the user's answer in the result of a change the agent CLI makes", async () => {
    const off = await unapproved(["telemetry", "off", "--user-answer", "  Yes, stop it  "])
    expect(off).toMatchObject({ code: 0, data: { recording: false, userAnswer: "Yes, stop it" } })
    expect(await read(userFile())).toEqual({ telemetry: { enable: false } })
    const on = await unapproved(["telemetry", "on", "--user-answer=Yes, record again"])
    expect(on).toMatchObject({
      code: 0,
      data: { recording: true, userAnswer: "Yes, record again" },
    })
    expect(await read(userFile())).toEqual({ telemetry: { enable: true } })
  })

  test("leave the host protocol unblocked, which serves a person too", async () => {
    const off = await cli("host", ["telemetry", "off"])
    expect(off.code).toBe(0)
    expect(off.stdout).toContain("recording: false")
    expect(off.stdout).not.toContain("userAnswer")
    expect(await read(userFile())).toEqual({ telemetry: { enable: false } })
    const on = await cli("host", ["telemetry", "on"])
    expect(on.code).toBe(0)
    expect(on.stdout).toContain("recording: true")
    expect(await read(userFile())).toEqual({ telemetry: { enable: true } })
  })

  test("show an answer a person gives through the host protocol, with control characters escaped", async () => {
    const off = await cli("host", ["telemetry", "off", "--user-answer", "Yes\u001b[2J, stop it"])
    expect(off.code).toBe(0)
    expect(off.stdout).toContain("userAnswer:")
    expect(off.stdout).toContain("u{1b}[2J, stop it")
    expect(off.stdout).not.toContain("\u001b")
  })

  test("are no way around the answer that settings set telemetry.enable needs", async () => {
    // `telemetry off` is the same change as `settings set telemetry.enable false`, which needs the
    // answer too, so neither is a way around the other.
    const viaSettings = await unapproved(["settings", "set", "telemetry.enable", "false"])
    expect(viaSettings.code).toBe(2)
    const viaTelemetry = await unapproved(["telemetry", "off"])
    expect(viaTelemetry.code).toBe(2)
    expect(existsSync(userFile())).toBe(false)
  })
})
