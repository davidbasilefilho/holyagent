import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"

import { makeContext } from "@holyagent/core"
import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { executeNative } from "../src/native/catalog.ts"
import { encodeRecord } from "../src/toon.ts"
import { cleanup, GIT_ENV, initRepo, seed, sh } from "./vcs-fixtures.ts"

let base: string
let root: string
let home: string
let bin: string

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-council-output-")))
  root = join(base, "project")
  home = join(base, "home")
  bin = join(base, "bin")
  await mkdir(join(root, ".holyagent"), { recursive: true })
  await mkdir(join(home, ".holyagent"), { recursive: true })
  await mkdir(bin)
})
afterEach(() => rm(base, { recursive: true, force: true }))

/** A login command that exits with `code` and logs each call to `calls.log`. */
const stub = async (name: string, code: number) => {
  const file = join(bin, name)
  await writeFile(
    file,
    `#!/bin/sh\nprintf '%s %s\\n' "${name}" "$*" >> '${join(base, "calls.log")}'\nexit ${code}\n`,
  )
  await chmod(file, 0o755)
}
const calls = async () =>
  (await Bun.file(join(base, "calls.log")).exists())
    ? (await readFile(join(base, "calls.log"), "utf8")).trim().split("\n")
    : []

const userConfig = (value: unknown) =>
  writeFile(join(home, ".holyagent", "config.json"), JSON.stringify(value))
const projectConfig = (value: unknown) =>
  writeFile(join(root, ".holyagent", "config.json"), JSON.stringify(value))

const fields = async (args: ReadonlyArray<string>, input?: unknown, host = "claude") => {
  const result = await Effect.runPromise(
    run(args, {
      cwd: root,
      env: {
        HOME: home,
        HOLYAGENT_HOME: home,
        HOLYAGENT_HOST: host,
        PATH: [bin, process.env.PATH ?? ""].join(delimiter),
      },
      stdin: Effect.succeed(input === undefined ? "" : JSON.stringify(input)),
    }),
  )
  if (result.code !== 0) throw new Error(result.stderr || result.stdout)
  return decode(result.stdout.split("\nprompt:\n")[0] ?? "") as Record<string, unknown>
}

const draft = {
  roleTask: "Worker.implementation",
  objective: "Build the fixture",
  ownershipPaths: ["src/a.ts"],
  criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
}
const rowsOf = (output: Record<string, unknown>) =>
  (output["council"] as ReadonlyArray<Record<string, unknown>>).map(
    ({ member, role, assignment, provider, model, effort }) => ({
      member,
      role,
      assignment,
      provider,
      model,
      effort,
    }),
  )

describe.skipIf(process.platform === "win32")("the council in plan and dispatch", () => {
  test("dispatch lists each member that can take part, apart from the routing, and the ones it skips", async () => {
    await userConfig({
      council: { enable: true, members: [{ integration: "codex" }, { integration: "pi" }] },
    })
    await stub("codex", 0)
    await stub("pi", 1)
    await fields(["intent", "create"], { objective: "Council fixture" })
    const dispatched = await fields(["assignment", "dispatch"], draft)
    const id = String(dispatched.id)
    // The routing is the session's own: Claude Code, on its tiers.
    expect(dispatched.model).toBe("sonnet")
    expect(rowsOf(dispatched)).toEqual([
      {
        member: "codex",
        role: "delegate",
        assignment: id,
        provider: "openai",
        model: "gpt-6.3-astra",
        effort: "xhigh",
      },
      {
        member: "codex",
        role: "review",
        assignment: id,
        provider: "openai",
        model: "gpt-6.3-astra",
        effort: "xhigh",
      },
      {
        member: "codex",
        role: "opine",
        assignment: undefined,
        provider: "openai",
        model: "gpt-6.3-astra",
        effort: "xhigh",
      },
    ])
    expect(dispatched["councilSkipped"]).toEqual([
      { member: "pi", reason: expect.stringContaining("not logged in") },
    ])
    expect(await calls()).toEqual(
      expect.arrayContaining(["codex login status", expect.stringContaining("pi auth check")]),
    )
  })

  test("plan lists the members for the Assignments it recommends", async () => {
    await userConfig({
      council: { enable: true, members: [{ integration: "codex", roles: ["review"] }] },
    })
    await stub("codex", 0)
    await fields(["intent", "create"], { objective: "Council fixture" })
    const made = await fields(["assignment", "create"], draft)
    const plan = await fields(["plan"])
    expect(rowsOf(plan)).toEqual([
      {
        member: "codex",
        role: "review",
        assignment: String(made.id),
        provider: "openai",
        model: "gpt-6.3-astra",
        effort: "xhigh",
      },
    ])
    // Nothing is skipped, and a list with nothing in it is left out.
    expect(plan).not.toHaveProperty("councilSkipped")
  })

  test("the root's own integration is never listed, and a member that is not logged in is skipped", async () => {
    await userConfig({
      council: { enable: true, members: [{ integration: "claude" }, { integration: "codex" }] },
    })
    await stub("claude", 0)
    await stub("codex", 1)
    await fields(["intent", "create"], { objective: "Council fixture" })
    const dispatched = await fields(["assignment", "dispatch"], draft)
    expect(dispatched).not.toHaveProperty("council")
    const skipped = dispatched["councilSkipped"] as ReadonlyArray<{
      member: string
      reason: string
    }>
    expect(skipped.map(({ member }) => member)).toEqual(["claude", "codex"])
    expect(skipped[0]?.reason).toContain("root runs in")
    expect(skipped[1]?.reason).toContain("codex login")
    // The root's integration costs no process, and the other's login was asked once.
    expect(await calls()).toEqual(["codex login status"])
  })

  test("a project cannot turn it on: nothing is printed and no login is checked", async () => {
    await projectConfig({ council: { enable: true, members: [{ integration: "codex" }] } })
    await stub("codex", 0)
    await fields(["intent", "create"], { objective: "Council fixture" })
    const dispatched = await fields(["assignment", "dispatch"], draft)
    expect(dispatched).not.toHaveProperty("council")
    expect(dispatched).not.toHaveProperty("councilSkipped")
    const plan = await fields(["plan"])
    expect(plan).not.toHaveProperty("council")
    expect(await calls()).toEqual([])
  })

  test("with the council off, plan and dispatch print as before", async () => {
    await userConfig({ council: { enable: false, members: [{ integration: "codex" }] } })
    await stub("codex", 0)
    await fields(["intent", "create"], { objective: "Council fixture" })
    const dispatched = await fields(["assignment", "dispatch"], draft)
    expect(Object.keys(dispatched).filter((key) => key.startsWith("council"))).toEqual([])
    expect(await calls()).toEqual([])
  })
})

describe.skipIf(process.platform === "win32")("the council in the native tools", () => {
  const native = async (command: string, input: unknown, council?: "wired") => {
    const context = await Effect.runPromise(
      makeContext({
        cwd: root,
        env: { HOME: home, HOLYAGENT_HOME: home, HOLYAGENT_TELEMETRY: "off" },
        host: "claude",
        authorize: () => true,
        ...(council === undefined ? {} : { council: () => Effect.succeed([]) }),
      }),
    )
    return encodeRecord(await Effect.runPromise(executeNative(context, command, input)))
  }

  test.each([
    ["no login check", undefined],
    ["the council off", "wired" as const],
  ])("plan and dispatch print no council key with %s", async (_, council) => {
    await fields(["intent", "create"], { objective: "Council fixture" })
    await fields(["assignment", "create"], draft)
    // A top-level key, since the scratch paths in the output spell the word too.
    expect(await native("plan", {}, council)).not.toMatch(/^council/m)
    expect(await native("assignment dispatch", draft, council)).not.toMatch(/^council/m)
  })
})

describe.skipIf(process.platform === "win32")("the council in plan under the state branch", () => {
  afterEach(cleanup)

  test("a state write while the login checks run does not fail plan", async () => {
    const repo = await initRepo()
    await seed(repo, { "a.txt": "a\n" })
    await sh(repo, ["git", "config", "holyagent.stateMode", "branch"])
    await userConfig({ council: { enable: true, members: [{ integration: "codex" }] } })
    // The login check says it started, then takes its time: a state write lands meanwhile.
    const started = join(base, "started")
    const file = join(bin, "codex")
    await writeFile(file, `#!/bin/sh\ntouch '${started}'\nsleep 2\nexit 0\n`)
    await chmod(file, 0o755)
    const holy = (args: ReadonlyArray<string>, input?: unknown) =>
      Effect.runPromise(
        run(args, {
          cwd: repo,
          env: {
            ...GIT_ENV,
            HOME: home,
            HOLYAGENT_HOME: home,
            HOLYAGENT_HOST: "claude",
            PATH: [bin, process.env.PATH ?? ""].join(delimiter),
          },
          stdin: Effect.succeed(input === undefined ? "" : JSON.stringify(input)),
        }),
      )
    expect((await holy(["intent", "create"], { objective: "Council fixture" })).code).toBe(0)
    expect((await holy(["assignment", "create"], draft)).code).toBe(0)

    const planned = holy(["plan"])
    while (!(await Bun.file(started).exists())) await Bun.sleep(20)
    expect((await holy(["assignment", "create"], { ...draft, objective: "Another" })).code).toBe(0)

    const result = await planned
    expect(result.stderr).not.toContain("state changed during the read")
    expect(result.code).toBe(0)
    expect(result.stdout).toContain("council")
  }, 30_000)
})
