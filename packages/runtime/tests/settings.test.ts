import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Config, ConfigFile } from "@holyagent/core/config/schema.ts"
import {
  COLLAPSED_PREFIXES,
  INTEGRATIONS,
  SETTING_GROUPS,
  SETTINGS,
  settingNamed,
} from "@holyagent/core/config/settings.ts"
import { $ } from "bun"
import { Effect, Schema } from "effect"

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
const agent = async (argv: ReadonlyArray<string>, env: Record<string, string> = {}) => {
  const result = await cli("agent", argv, env)
  return { ...result, data: decodeRecord(result.stdout) as Record<string, any> }
}

describe("the settings catalogue", () => {
  const leaves = (ast: any, prefix: ReadonlyArray<string>): ReadonlyArray<string> =>
    ast._tag === "Objects" && ast.indexSignatures.length === 0
      ? ast.propertySignatures.flatMap((signature: any) =>
          leaves(signature.type, [...prefix, signature.name]),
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
    for (const integration of INTEGRATIONS) {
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
    expect(config.telemetry).toEqual({ enable: true, autosync: false })
    expect(config.codex).toEqual({})
    expect(config.claude).toEqual({})
    expect(config.pi.telemetry).toBeUndefined()
    const strict = Schema.decodeUnknownEffect(ConfigFile, { onExcessProperty: "error" })
    await expect(Effect.runPromise(strict({ codex: { anything: 1 } }))).rejects.toThrow()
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
    expect(stdout).toContain("settings[3]{group,key,value,source,description}:")
    expect(data["settings"]).toEqual([
      expect.objectContaining({
        group: "telemetry",
        key: "telemetry.enable",
        value: true,
        source: "default",
      }),
      expect.objectContaining({ key: "telemetry.autosync", value: false, source: "default" }),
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
      codex: { telemetry: { enable: true } },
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
    expect(await effective({ HOLYAGENT_HOST: "codex" })).toMatchObject({
      value: true,
      source: "user, from codex.telemetry.enable",
      integration: "codex",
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
    expect(await effective({}, ["--integration", "codex"])).toMatchObject({ value: true })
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
      expect.objectContaining({ key: "claude.telemetry.enable", value: false, source: "user" }),
      expect.objectContaining({ key: "claude.telemetry.autosync", value: null, source: "default" }),
    ])
  })
})

describe("settings set and unset", () => {
  test("write the user file by default and report the value that now applies", async () => {
    const result = await agent(["settings", "set", "telemetry.autosync", "on"])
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
    for (const bad of ["", " leading", "a".repeat(41), "line\nbreak", "semi;colon"]) {
      const refused = await cli("public", ["settings", "set", "telemetry.machineName", bad])
      expect({ bad, code: refused.code }).toEqual({ bad, code: 2 })
    }
    expect(await read(userFile())).toEqual({ telemetry: { machineName: "work laptop" } })
    const project = await cli("public", [
      "settings",
      "set",
      "--project",
      "telemetry.machineName",
      "x",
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

  test("--project writes the project's file", async () => {
    const result = await agent(["settings", "set", "--project", "pi.codemode.maxWorkers", "9"])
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
      ["telemetry.enable", "maybe", "true, false, on or off"],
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

  test("refuse --project for a setting only the user decides, with a hint", async () => {
    for (const key of ["telemetry.enable", "claude.telemetry.autosync", "pi.features.autoReview"]) {
      const result = await cli("public", ["settings", "set", "--project", key, "true"])
      expect({ key, code: result.code }).toEqual({ key, code: 3 })
      expect(result.stderr).toContain("read from the user's config alone")
      expect(result.stderr).toContain("Leave out --project")
    }
    expect(existsSync(projectFile())).toBe(false)
  })

  test("refuse --project to turn on what the user file switched off for good, and accept the off value", async () => {
    await write(userFile(), { pi: { features: { computerUse: false } } })
    const on = await cli("public", [
      "settings",
      "set",
      "--project",
      "pi.features.computerUse",
      "true",
    ])
    expect(on.code).toBe(3)
    expect(on.stderr).toContain("switched off for good")
    expect(existsSync(projectFile())).toBe(false)
    const off = await cli("public", [
      "settings",
      "set",
      "--project",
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

  test("--project is refused at user-only keys for unset as well", async () => {
    const result = await cli("public", ["settings", "unset", "--project", "telemetry.enable"])
    expect(result.code).toBe(3)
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
    const result = await agent(["settings", "set", "--project", "telemetry.enable", "false"])
    expect(result.code).toBe(3)
    expect(result.data["error"]).toMatchObject({ tag: "SettingRefused" })
    expect(result.data["error"].hint).toContain("Leave out --project")
  })

  test("carries the user-permission rule in its help, its command help and the result of a change", async () => {
    const help = await agent(["settings", "help"])
    expect(help.code).toBe(0)
    expect(help.data["rules"]).toContain(SETTINGS_PERMISSION)
    expect(help.data["groups"].map(({ name }: { name: string }) => name)).toEqual([
      "telemetry",
      "claude",
      "codex",
      "pi",
      "vcs",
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
    for (const host of ["claude", "pi", "codex"]) {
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
      data: decodeRecord(result.stdout.toString()) as Record<string, any>,
    }
  }

  test("the Claude and Pi agent CLIs run settings and resolve their own override; Codex resolves with --integration", async () => {
    await write(userFile(), {
      telemetry: { enable: true },
      claude: { telemetry: { enable: false } },
      pi: { telemetry: { enable: false, autosync: true } },
      codex: { telemetry: { enable: false } },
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
    // Codex has no host of its own yet: the agent CLI names the integration by flag.
    const codex = await entry("../src/cli/agent-main.ts", [
      "settings",
      "get",
      "telemetry.enable",
      "--integration",
      "codex",
    ])
    expect(codex.data).toMatchObject({ integration: "codex", value: false })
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
    expect((await cli("public", ["--help"])).stdout).toContain(
      "settings [list|ls|get|set|unset|help]",
    )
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
