import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"

// The hooks as the CLI runs them: a payload on stdin, the host's JSON on stdout. The root's model
// is recorded in the temporary folder, which `tmpdir()` reads at each call, so each file gives the
// record a folder of its own.
setDefaultTimeout(PROCESS_TIMEOUT_MS)
afterAll(() => setDefaultTimeout(30_000))

let project: string
let home: string
const previous = process.env.TMPDIR

beforeAll(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-hook-project-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-hook-home-")))
  process.env.TMPDIR = home
})
afterAll(async () => {
  if (previous === undefined) delete process.env.TMPDIR
  else process.env.TMPDIR = previous
  await Promise.all([
    rm(project, { recursive: true, force: true }),
    rm(home, { recursive: true, force: true }),
  ])
})

/** Runs `holyagent hook <name>` with the payload on stdin, as the host protocol does. */
const hook = (name: string, payload: unknown, env: Record<string, string> = {}) =>
  Effect.runPromise(
    run(
      ["hook", name],
      {
        cwd: project,
        env: { HOME: home, HOLYAGENT_TELEMETRY: "off", ...env },
        stdin: Effect.succeed(typeof payload === "string" ? payload : JSON.stringify(payload)),
      },
      "host",
    ),
  )

const start = (session: string, over: Record<string, unknown> = {}) => ({
  session_id: session,
  hook_event_name: "SessionStart",
  source: "startup",
  agent_type: "holyagent",
  ...over,
})

const launch = (session: string, input: Record<string, unknown> = {}) => ({
  session_id: session,
  hook_event_name: "PreToolUse",
  tool_name: "Agent",
  tool_input: { description: "look", prompt: "Look at the parser.", ...input },
})

const decision = (stdout: string) =>
  (JSON.parse(stdout) as { hookSpecificOutput: Record<string, string> }).hookSpecificOutput

describe("hook model-guard", () => {
  test("refuses a launch on the root's own model once session-start recorded the model", async () => {
    expect((await hook("session-start", start("cli-1", { model: "claude-opus-5-5" }))).code).toBe(0)
    const refused = await hook("model-guard", launch("cli-1", { subagent_type: "general-purpose" }))
    expect({ code: refused.code, stderr: refused.stderr }).toEqual({ code: 0, stderr: "" })
    expect(decision(refused.stdout)).toMatchObject({
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
    })
    expect(decision(refused.stdout)["permissionDecisionReason"]).toContain(
      'Pass `model` as another family ("sonnet" or "haiku")',
    )
    const other = await hook(
      "model-guard",
      launch("cli-1", { subagent_type: "general-purpose", model: "sonnet" }),
    )
    expect(other).toEqual({ code: 0, stdout: "", stderr: "" })
  })

  test("lets a launch through that gives the exception line", async () => {
    await hook("session-start", start("cli-2", { model: "opus" }))
    const result = await hook(
      "model-guard",
      launch("cli-2", { prompt: "Same model because: it needs the full conversation." }),
    )
    expect(result).toEqual({ code: 0, stdout: "", stderr: "" })
  })

  test("follows PostModelSwitch", async () => {
    await hook("session-start", start("cli-3", { model: "opus" }))
    const call = launch("cli-3", { model: "sonnet" })
    expect((await hook("model-guard", call)).stdout).toBe("")
    const switched = await hook("model-guard", {
      session_id: "cli-3",
      hook_event_name: "PostModelSwitch",
      from_model: "opus",
      to_model: "sonnet",
    })
    expect(switched).toEqual({ code: 0, stdout: "", stderr: "" })
    expect(decision((await hook("model-guard", call)).stdout)["permissionDecision"]).toBe("deny")
  })

  test("with an unknown model lets an explicit model through", async () => {
    expect((await hook("model-guard", launch("cli-unknown", { model: "opus" }))).stdout).toBe("")
    expect((await hook("model-guard", launch("cli-unknown"))).stdout).not.toBe("")
  })

  test("reads CLAUDE_CODE_SUBAGENT_MODEL from the environment of the hook", async () => {
    await hook("session-start", start("cli-4", { model: "opus" }))
    const call = launch("cli-4", { subagent_type: "general-purpose" })
    expect((await hook("model-guard", call, { CLAUDE_CODE_SUBAGENT_MODEL: "haiku" })).stdout).toBe(
      "",
    )
    expect(
      (await hook("model-guard", call, { CLAUDE_CODE_SUBAGENT_MODEL: "opus" })).stdout,
    ).not.toBe("")
  })

  test("fails with one stderr line and exit 1 on a payload it cannot read, which lets the launch through", async () => {
    const result = await hook("model-guard", "not json")
    expect(result.code).toBe(1)
    expect(result.stdout).toBe("")
    expect(result.stderr).toStartWith("holyagent hook model-guard: ")
  })
})

describe("the model fields of a payload", () => {
  test("session-start says the same with the model as without it", async () => {
    const without = await hook("session-start", start("cli-5"))
    const withModel = await hook("session-start", start("cli-6", { model: "claude-opus-5-5" }))
    expect(withModel).toEqual(without)
    expect(without.code).toBe(0)
  })

  test("a field of another shape leaves every hook working and nothing recorded", async () => {
    for (const odd of [5, null, { id: "opus" }, ["opus"], ""]) {
      const result = await hook("session-start", start("cli-7", { model: odd, to_model: odd }))
      expect(result.code, JSON.stringify(odd)).toBe(0)
      expect(result.stderr).toBe("")
    }
    expect((await hook("model-guard", launch("cli-7", { model: "opus" }))).stdout).toBe("")
    const switched = await hook("model-guard", {
      session_id: "cli-7",
      hook_event_name: "PostModelSwitch",
      to_model: { id: "opus" },
    })
    expect(switched).toEqual({ code: 0, stdout: "", stderr: "" })
    expect((await hook("agent-launch", { tool_name: "Agent", model: 5 })).code).toBe(0)
  })

  test("a start that names no model keeps the model an earlier one recorded", async () => {
    await hook("session-start", start("cli-8", { model: "sonnet" }))
    await hook("session-start", start("cli-8", { source: "resume" }))
    const call = launch("cli-8", { subagent_type: "general-purpose", model: "sonnet" })
    expect(decision((await hook("model-guard", call)).stdout)["permissionDecision"]).toBe("deny")
  })
})
