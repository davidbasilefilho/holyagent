import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { existsSync } from "node:fs"
import * as filesystem from "node:fs/promises"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { ConfigFile } from "@holyagent/core/config/schema.ts"
import { setSetting, SETTINGS, settingNamed } from "@holyagent/core/config/settings.ts"
import { $ } from "bun"
import { Effect } from "effect"
import type { AST } from "effect/SchemaAST"

import { AGENT_PROFILE } from "../src/cli/agent-commands.ts"
import { runWith } from "../src/cli/engine.ts"
import { run } from "../src/cli/program.ts"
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
    const unlisted = expected.filter((path) => !keys.has(path))
    expect(unlisted).toEqual([])
    expect(keys.has("telemetry.enable")).toBe(true)
    expect(keys.has("pi.routes.Worker.implementation.model")).toBe(true)
  })
})

describe("settings list", () => {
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

  test("releaseChannel is listed unset, set as latest, next, dev or an exact version, refused as anything else, and only the user decides it", async () => {
    expect(settingNamed("releaseChannel")).toMatchObject({
      type: { kind: "string" },
      userOnly: true,
      group: "general",
    })
    const listed = await agent(["settings", "ls"])
    expect(listed.data["settings"]).toContainEqual(
      expect.objectContaining({ key: "releaseChannel", source: "default" }),
    )
    for (const good of ["latest", "next", "dev", "0.5.0", "0.5.1-dev.20261212.ab12cd3"]) {
      const set = await agent(["settings", "set", "releaseChannel", good])
      expect({ good, code: set.code }).toEqual({ good, code: 0 })
      expect(await read(userFile())).toEqual({ releaseChannel: good })
    }
    // The value goes into a command a cloud environment runs as root: nothing a shell reads as
    // more than a word, and no range or tag but the two.
    for (const bad of [
      "",
      "beta",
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

  test("refuse a value the schema rejects, and write nothing", async () => {
    for (const [key, value, message] of [
      ["pi.codemode.maxWorkers", "99", "whole number from 1 to 16"],
      ["pi.codemode.maxWorkers", "2.5", "whole number"],
      ["telemetry.enable", "maybe", "telemetry.enable takes true or false."],
      ["pi.provider", "gpt", "one of kimi-coding-global"],
      ["pi.providers", "zai,nope", "comma-separated list of"],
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
    expect(existsSync(userFile())).toBe(false)
  })

  test("load a legacy config with removed routing settings and several pi.providers without error", async () => {
    await write(userFile(), {
      pi: { providers: ["kimi-coding-global", "openai-codex"] },
      routing: {
        version: 1,
        maxAgeDays: 30,
        candidates: [],
        benchmarks: [],
        evidence: {
          version: 1,
          revision: "legacy",
          retrievedAt: "2026-12-01T00:00:00Z",
          generatedAt: "2026-12-01T00:00:00Z",
          rows: [],
        },
      },
    })
    const result = await agent(["settings", "get", "pi.providers"])
    expect(result.code).toBe(0)
    expect(result.data["value"]).toEqual(["kimi-coding-global", "openai-codex"])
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
})

describe("pi.features.web, whose disabled state is the boolean false", () => {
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
})
