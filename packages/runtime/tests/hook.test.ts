import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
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

describe("the hook input", () => {
  test("a model field of any shape leaves every hook working", async () => {
    for (const odd of [5, null, { id: "opus" }, ["opus"], "", "opus"]) {
      const result = await hook("session-start", start("cli-7", { model: odd, to_model: odd }))
      expect(result.code, JSON.stringify(odd)).toBe(0)
      expect(result.stderr).toBe("")
    }
    expect((await hook("agent-launch", { tool_name: "Agent", model: 5 })).code).toBe(0)
  })
})
