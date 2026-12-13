import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { planCodexHost } from "../src/setup/codex/setup.ts"

const plan = (before: string) => Effect.runPromise(planCodexHost(before))

const table = (newline = "\n") =>
  `[shell_environment_policy.set]${newline}HOLYAGENT_HOST = "codex"${newline}`

/** The table of a plan that appends, parsed the way Codex reads the file. */
const appended = async (before: string) => {
  const result = await plan(before)
  if (result.kind !== "append") throw new Error(`Expected an append, got ${result.kind}`)
  expect(result.next.startsWith(before)).toBe(true)
  return result.next
}

describe("the Codex host announcement in config.toml", () => {
  test("a new or empty config gets the one table, and the settings before it stay as they are", async () => {
    expect(await appended("")).toBe(table())
    expect(await appended('model = "gpt-6.2"\n')).toBe(`model = "gpt-6.2"\n\n${table()}`)
    expect(await appended('model = "gpt-6.2"')).toBe(`model = "gpt-6.2"\n\n${table()}`)
    expect(await appended("# only a comment\n")).toBe(`# only a comment\n\n${table()}`)
  })

  test("a CRLF file keeps its line endings", async () => {
    const before = 'model = "gpt-6.2"\r\n[features]\r\nplugins = true\r\n'
    expect(await appended(before)).toBe(`${before}\r\n${table("\r\n")}`)
  })

  test("the appended file reads as the old settings plus the one variable", async () => {
    const before = [
      'model = "gpt-6.2"',
      "",
      "[shell_environment_policy]",
      'inherit = "core"',
      'exclude = ["*SECRET*"]',
      "",
      "[features]",
      "plugins = true",
      "",
    ].join("\n")
    const next = await appended(before)
    expect(Bun.TOML.parse(next)).toEqual({
      ...(Bun.TOML.parse(before) as object),
      shell_environment_policy: {
        inherit: "core",
        exclude: ["*SECRET*"],
        set: { HOLYAGENT_HOST: "codex" },
      },
    })
  })

  test("a profile that already sets it to codex is left alone, and so is the result of a run", async () => {
    expect(await plan(table())).toEqual({ kind: "present" })
    expect(await plan(`model = "x"\n\n${table()}[features]\nplugins = true\n`)).toEqual({
      kind: "present",
    })
    expect(await plan(await appended('model = "x"\n'))).toEqual({ kind: "present" })
  })

  test("a value the person set to something else stands", async () => {
    const result = await plan('[shell_environment_policy.set]\nHOLYAGENT_HOST = "pi"\n')
    expect(result).toMatchObject({ kind: "kept" })
    expect(JSON.stringify(result)).toContain("another value")
  })

  test("include_only that would hide the variable keeps the profile as it is", async () => {
    for (const hidden of ['["PATH", "HOME"]', '["HOLYAGENT_*X"]', '["codex"]'])
      expect(
        await plan(`[shell_environment_policy]\ninclude_only = ${hidden}\n`),
        hidden,
      ).toMatchObject({ kind: "kept" })
    for (const shown of ['["PATH", "HOLYAGENT_*"]', '["holyagent_host"]', '["*"]', "[]"])
      expect(
        await plan(`[shell_environment_policy]\ninclude_only = ${shown}\n`),
        shown,
      ).toMatchObject({ kind: "append" })
  })

  test("a policy a table cannot extend is kept, never rewritten", async () => {
    for (const config of [
      '[shell_environment_policy]\ninherit = "core"\n\n[shell_environment_policy.set]\nFOO = "1"\n',
      'shell_environment_policy = { inherit = "core" }\n',
      'shell_environment_policy.set = { FOO = "1" }\n',
    ]) {
      const result = await plan(config)
      expect(result, config).toMatchObject({ kind: "kept" })
    }
  })

  test("a config that is not TOML fails the plan and is not guessed at", async () => {
    await expect(plan("model = \n[")).rejects.toBeDefined()
  })
})
