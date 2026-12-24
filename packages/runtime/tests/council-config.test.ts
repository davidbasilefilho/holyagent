import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { loadConfig } from "@holyagent/core/config/load.ts"
import { ConfigFile } from "@holyagent/core/config/schema.ts"
import { SETTING_GROUPS, settingNamed } from "@holyagent/core/config/settings.ts"
import { Effect, Schema } from "effect"

import { AGENT_PROFILE } from "../src/cli/agent-commands.ts"
import { runWith } from "../src/cli/engine.ts"
import { run } from "../src/cli/program.ts"
import { decodeRecord } from "../src/toon.ts"
import { cleanup, put, scratch } from "./vcs-fixtures.ts"

afterEach(cleanup)

const strict = (input: unknown) =>
  Effect.runPromise(Schema.decodeUnknownEffect(ConfigFile, { onExcessProperty: "error" })(input))

/** A home and a project state folder holding the config texts given. */
const where = async (files: { user?: unknown; project?: unknown } = {}) => {
  const home = await scratch()
  const project = await scratch()
  await put(
    home,
    files.user === undefined ? {} : { ".holyagent/config.json": JSON.stringify(files.user) },
  )
  await put(
    project,
    files.project === undefined ? {} : { "config.json": JSON.stringify(files.project) },
  )
  return { env: { HOLYAGENT_HOME: home }, projectDirectories: [project] }
}

const council = async (files: { user?: unknown; project?: unknown }) =>
  (await Effect.runPromise(loadConfig(await where(files)))).council

describe("the council settings", () => {
  test("are off and name no member until the user says otherwise", async () => {
    expect(await council({})).toEqual({ enable: false, members: [] })
  })

  test("take members with all roles by default or with a subset of them", async () => {
    const config = await council({
      user: {
        council: {
          enable: true,
          members: [
            { integration: "codex" },
            { integration: "pi", roles: ["review", "opine"] },
            { integration: "claude", roles: ["delegate"] },
          ],
        },
      },
    })
    expect(config.enable).toBe(true)
    expect(config.members).toEqual([
      { integration: "codex" },
      { integration: "pi", roles: ["review", "opine"] },
      { integration: "claude", roles: ["delegate"] },
    ])
  })

  test.each([
    ["an empty role list", { integration: "codex", roles: [] }],
    ["a role that does not exist", { integration: "codex", roles: ["merge"] }],
    ["a role named twice", { integration: "codex", roles: ["review", "review"] }],
    ["an integration that does not exist", { integration: "gemini" }],
    ["a model of its own", { integration: "codex", model: "gpt-6.3-astra" }],
    ["no integration", { roles: ["review"] }],
  ])("refuse %s", async (_, member) => {
    await expect(strict({ council: { members: [member] } })).rejects.toThrow()
  })

  test("refuse one integration named twice and any key they do not have", async () => {
    await expect(
      strict({
        council: { members: [{ integration: "pi" }, { integration: "pi", roles: ["opine"] }] },
      }),
    ).rejects.toThrow("pi more than once")
    await expect(strict({ council: { enable: true, quorum: 2 } })).rejects.toThrow()
    await expect(strict({ council: { enable: "yes" } })).rejects.toThrow()
  })

  test("are listed under their own group, with a description, as the user's alone", () => {
    expect(SETTING_GROUPS.map(({ name }) => name)).toContain("council")
    expect(settingNamed("council.enable")).toMatchObject({
      group: "council",
      type: { kind: "boolean" },
      userOnly: true,
    })
    expect(settingNamed("council.members")).toMatchObject({
      group: "council",
      type: { kind: "json" },
      userOnly: true,
    })
    for (const path of ["council.enable", "council.members"])
      expect(settingNamed(path)?.description.length).toBeGreaterThan(20)
  })
})

describe("who decides the council", () => {
  test("a project that turns it on does not, with the user's answer unset", async () => {
    const config = await council({
      project: { council: { enable: true, members: [{ integration: "codex" }] } },
    })
    expect(config).toEqual({ enable: false, members: [] })
  })

  test("a project that turns it off does not keep the user's choice from standing", async () => {
    const config = await council({
      user: { council: { enable: true, members: [{ integration: "codex" }] } },
      project: { council: { enable: false } },
    })
    expect(config.enable).toBe(true)
    expect(config.members).toEqual([{ integration: "codex" }])
  })

  test("the user's own answer turns it on", async () => {
    expect((await council({ user: { council: { enable: true } } })).enable).toBe(true)
  })

  test("a project's members are ignored, with and without members of the user's", async () => {
    const project = { council: { members: [{ integration: "pi", roles: ["delegate"] }] } }
    expect((await council({ project })).members).toEqual([])
    expect(
      (
        await council({
          user: { council: { members: [{ integration: "codex" }] } },
          project,
        })
      ).members,
    ).toEqual([{ integration: "codex" }])
  })

  test("a project that sets other keys still has them applied", async () => {
    const config = await Effect.runPromise(
      loadConfig(
        await where({
          project: { council: { enable: true }, vcs: { allowWords: ["a"] } },
        }),
      ),
    )
    expect(config.vcs.allowWords).toEqual(["a"])
    expect(config.council.enable).toBe(false)
  })
})

describe("settings set for the council", () => {
  let home: string
  let project: string
  beforeEach(async () => {
    const base = await mkdtemp(join(tmpdir(), "holyagent-council-settings-"))
    home = join(base, "home")
    project = join(base, "project")
    await mkdir(home, { recursive: true })
    await mkdir(project, { recursive: true })
  })
  afterEach(() => rm(join(home, ".."), { recursive: true, force: true }))

  const agent = async (argv: ReadonlyArray<string>) => {
    const result = await Effect.runPromise(
      runWith(
        argv[0] === "settings" && argv[1] === "set"
          ? [...argv, "--user-answer", "Yes, change it"]
          : argv,
        { cwd: project, env: { HOME: home, HOLYAGENT_HOME: home }, stdin: Effect.succeed("") },
        "agent",
        AGENT_PROFILE,
      ),
    )
    return { ...result, data: decodeRecord(result.stdout) as Record<string, unknown> }
  }
  const publicCli = (argv: ReadonlyArray<string>) =>
    Effect.runPromise(
      run(
        argv,
        { cwd: project, env: { HOME: home, HOLYAGENT_HOME: home }, stdin: Effect.succeed("") },
        "public",
      ),
    )
  const userFile = () => join(home, ".holyagent", "config.json")

  test("saves the council in the user's config, and lists it from there", async () => {
    expect((await agent(["settings", "set", "council.enable", "true"])).code).toBe(0)
    const members = '[{"integration":"codex","roles":["review"]}]'
    expect((await agent(["settings", "set", "council.members", members])).code).toBe(0)
    expect(JSON.parse(await readFile(userFile(), "utf8"))).toEqual({
      council: { enable: true, members: [{ integration: "codex", roles: ["review"] }] },
    })
    const listed = await agent(["settings", "ls"])
    expect(listed.data["settings"]).toContainEqual(
      expect.objectContaining({ key: "council.enable", value: true, source: "user" }),
    )
  })

  test("refuses a member that repeats an integration, and writes nothing", async () => {
    const refused = await agent([
      "settings",
      "set",
      "council.members",
      '[{"integration":"pi"},{"integration":"pi"}]',
    ])
    expect(refused.code).not.toBe(0)
    await expect(readFile(userFile(), "utf8")).rejects.toThrow()
  })

  test("refuses to save either key in a project's config", async () => {
    for (const [key, value] of [
      ["council.enable", "true"],
      ["council.members", '[{"integration":"codex"}]'],
    ] as const) {
      const refused = await publicCli(["settings", "set", "--scope", "project", key, value])
      expect({ key, code: refused.code }).toEqual({ key, code: 3 })
      expect(refused.stderr).toContain("read from the user's config alone")
    }
    await expect(readFile(join(project, ".holyagent", "config.json"), "utf8")).rejects.toThrow()
    // A file a person wrote by hand is read, and its council keys are ignored, so the list is empty.
    await mkdir(join(project, ".holyagent"), { recursive: true })
    await writeFile(
      join(project, ".holyagent", "config.json"),
      JSON.stringify({ council: { enable: true } }),
    )
    const listed = await agent(["settings", "ls"])
    expect(listed.data["settings"]).toContainEqual(
      expect.objectContaining({ key: "council.enable", value: false, source: "default" }),
    )
  })
})
