import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"

import {
  CREATE_STATE_MODE_NOTICE,
  SESSION_STATE_MODE_NOTICE,
} from "../src/hooks/state-mode-notice.ts"
import { cleanup, fakeGitHub, initRepo, seed, sh, toon, vcs } from "./vcs-fixtures.ts"

// Each case runs a handful of git processes and the CLI in-process, slow on a Windows runner.
if (process.platform === "win32") setDefaultTimeout(60_000)
afterAll(() => setDefaultTimeout(30_000))
afterEach(cleanup)

/** A repository with one commit and no state, whose state mode no layer has chosen. */
const project = async () => {
  const dir = await initRepo()
  await seed(dir, { "a.txt": "a\n" })
  return dir
}

/** What the SessionStart hook adds to the context of a main thread that is not the root. */
const started = async (cwd: string) => {
  const result = await vcs(
    cwd,
    ["hook", "session-start"],
    fakeGitHub().layer,
    { hook_event_name: "SessionStart", source: "startup", cwd },
    { HOLYAGENT_TELEMETRY: "off" },
  )
  expect({ code: result.code, stderr: result.stderr }).toEqual({ code: 0, stderr: "" })
  return result.stdout === ""
    ? ""
    : (JSON.parse(result.stdout) as { hookSpecificOutput: { additionalContext: string } })
        .hookSpecificOutput.additionalContext
}

const create = async (cwd: string, objective: string) =>
  toon(await vcs(cwd, ["intent", "create"], fakeGitHub().layer, { objective }))

describe("the state-mode line while the project's mode is unset", () => {
  test("the lines are one line each and name the skill that makes the choice", () => {
    for (const line of [SESSION_STATE_MODE_NOTICE, CREATE_STATE_MODE_NOTICE]) {
      expect(line).not.toContain("\n")
      expect(line).toContain("state-mode skill")
      expect(line.length).toBeLessThan(200)
    }
    expect(SESSION_STATE_MODE_NOTICE).toContain("holyagent:state-mode")
    expect(SESSION_STATE_MODE_NOTICE).toContain("`intent create`")
  })

  test("session start carries the line while the mode is unset and the project holds no Intent", async () => {
    const dir = await project()
    const context = await started(dir)
    expect(context).toContain(SESSION_STATE_MODE_NOTICE)
    expect(context.split(SESSION_STATE_MODE_NOTICE)).toHaveLength(2)
  })

  test("session start leaves the line out once a mode is chosen, in any layer", async () => {
    const dir = await project()
    expect(
      toon(await vcs(dir, ["state", "mode", "local", "--clone"], fakeGitHub().layer)).mode,
    ).toBe("local")
    expect(await started(dir)).not.toContain("state mode is not chosen")
  })

  test("session start leaves the line out once the project holds an Intent, mode unset or not", async () => {
    const dir = await project()
    await create(dir, "Ship it")
    expect(toon(await vcs(dir, ["state", "mode"], fakeGitHub().layer)).configured).toBe(false)
    expect(await started(dir)).not.toContain("state mode is not chosen")
  })

  test("session start says nothing outside a git repository, where the mode cannot be read", async () => {
    const dir = await project()
    await sh(dir, ["rm", "-rf", ".git"])
    expect(await started(dir)).not.toContain("state mode is not chosen")
  })

  test("the result of the first intent create carries the line while the mode is unset", async () => {
    const dir = await project()
    const first = await create(dir, "Ship it")
    expect(first.notice).toBe(CREATE_STATE_MODE_NOTICE)
    expect(first.objective).toBe("Ship it")
  })

  test("a later intent create carries no line, since the project already holds an Intent", async () => {
    const dir = await project()
    await create(dir, "First")
    expect(await create(dir, "Second")).not.toHaveProperty("notice")
  })

  test("intent create carries no line once a mode is chosen", async () => {
    const dir = await project()
    await vcs(dir, ["state", "mode", "local", "--clone"], fakeGitHub().layer)
    const first = await create(dir, "Ship it")
    expect(first).not.toHaveProperty("notice")
    expect(first.objective).toBe("Ship it")
  })
})
