import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { readdirSync } from "node:fs"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"

// The hooks as the CLI runs them: a payload on stdin, the host's JSON on stdout. The temporary
// folder is `tmpdir()`'s at each call, so each file gives anything a hook writes there a folder of
// its own.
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

describe("the removed model guard", () => {
  test("the CLI has no model-guard hook: it denies no launch, on the root's own model or any other, and runs no command", async () => {
    expect((await hook("session-start", start("cli-1", { model: "claude-opus-5-5" }))).code).toBe(0)
    for (const input of [
      { subagent_type: "general-purpose" },
      { subagent_type: "general-purpose", model: "opus" },
      { subagent_type: "general-purpose", model: "sonnet" },
      { prompt: "Same model because: it needs the full conversation." },
    ]) {
      const result = await hook("model-guard", launch("cli-1", input))
      expect(result.code).toBe(2)
      expect(result.stdout).toBe("")
      expect(result.stderr).toContain("Unknown command hook model-guard")
    }
    const switched = await hook("model-guard", {
      session_id: "cli-1",
      hook_event_name: "PostModelSwitch",
      to_model: "sonnet",
    })
    expect(switched.code).toBe(2)
    expect(switched.stderr).toContain("Unknown command hook model-guard")
  })

  test("session-start says the same with the model as without it, and leaves no record of the model", async () => {
    const without = await hook("session-start", start("cli-5"))
    const withModel = await hook("session-start", start("cli-6", { model: "claude-opus-5-5" }))
    expect(withModel).toEqual(without)
    expect(without.code).toBe(0)
    // The record the guard kept in the temporary folder is not written any more.
    expect(
      readdirSync(home, { recursive: true, encoding: "utf8" }).filter((name) =>
        /model/i.test(name),
      ),
    ).toEqual([])
  })

  test("a model field of any shape leaves every hook working", async () => {
    for (const odd of [5, null, { id: "opus" }, ["opus"], "", "opus"]) {
      const result = await hook("session-start", start("cli-7", { model: odd, to_model: odd }))
      expect(result.code, JSON.stringify(odd)).toBe(0)
      expect(result.stderr).toBe("")
    }
    expect((await hook("agent-launch", { tool_name: "Agent", model: 5 })).code).toBe(0)
  })
})
