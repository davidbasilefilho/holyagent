import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { lstat, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import type { Payload } from "../src/cli/hook-payload.ts"
import {
  decideLaunch,
  EXCEPTION_LINE,
  hasExceptionLine,
  type Launch,
  modelGuardReply,
  modelKey,
  recordRootModel,
  recordSessionModel,
  rootModelOf,
  sameModelRefusal,
} from "../src/cli/model-guard.ts"

// The record of the root's model lives in the machine's temporary folder; the tests give it a
// folder of their own, which `tmpdir()` reads at each call.
let scratch: string
const previous = process.env.TMPDIR

beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "holyagent-model-guard-"))
  process.env.TMPDIR = scratch
})
afterAll(async () => {
  if (previous === undefined) delete process.env.TMPDIR
  else process.env.TMPDIR = previous
  await rm(scratch, { recursive: true, force: true })
})

const launch = (over: Partial<Launch> = {}): Launch => ({
  type: "general-purpose",
  model: undefined,
  prompt: "Look at the parser.",
  root: "opus",
  fallback: undefined,
  ...over,
})

/** The reason of a refused launch; fails the test for a launch that was let through. */
const refused = (over: Partial<Launch> = {}): string => {
  const verdict = decideLaunch(launch(over))
  if (verdict.allowed) throw new Error(`launch was allowed: ${JSON.stringify(over)}`)
  return verdict.reason
}

const allowed = (over: Partial<Launch> = {}) => decideLaunch(launch(over)).allowed

describe("a launch that would run on the root's own model", () => {
  test.each([undefined, "general-purpose", "Explore", "Plan", "claude", "web-fetch"])(
    "is refused for the built-in type %s with no model",
    (type) => {
      expect(allowed({ type })).toBe(false)
    },
  )

  test("is refused for a built-in type with no model even when the root's model is unknown", () => {
    const reason = refused({ root: undefined })
    expect(reason).toContain("This launch would run on your own model.")
    // The root's family is unknown, so every family is on offer.
    expect(reason).toContain('"sonnet", "opus" or "haiku"')
  })

  test("names the families to pass instead, never the root's own, and the exception line", () => {
    const reason = refused({ root: "opus" })
    expect(reason).toContain("your own model (opus)")
    expect(reason).toContain('"sonnet" or "haiku"')
    expect(reason).not.toContain('"opus"')
    expect(reason).toContain(`"${EXCEPTION_LINE}"`)
    expect(refused({ root: "sonnet" })).toContain('"opus" or "haiku"')
  })

  test("is refused for model inherit, which a specialist's own agent file does not exempt", () => {
    expect(allowed({ model: "inherit" })).toBe(false)
    const reason = refused({
      type: "holyagent:worker-implementation",
      model: "inherit",
      root: "opus",
    })
    expect(reason).toContain("holyagent:worker-implementation is routed to sonnet")
  })

  test.each(["opus", "OPUS", "claude-opus-5-5", "opus[1m]", " opus "])(
    "is refused for the explicit model %s of the root's family",
    (model) => {
      const reason = refused({ model })
      expect(reason).toContain(`The model "${model.trim()}" is your own (opus).`)
    },
  )

  test("is refused for the root's model on a specialist routed to another model", () => {
    const reason = refused({
      type: "holyagent:worker-implementation",
      model: "opus",
      root: "opus",
    })
    expect(reason).toContain("holyagent:worker-implementation is routed to sonnet")
    expect(reason).toContain("omit `model` to keep that")
    expect(reason).toContain('"sonnet" or "haiku"')
  })

  test("is refused when CLAUDE_CODE_SUBAGENT_MODEL, which a built-in type runs on, is the root's", () => {
    expect(allowed({ fallback: "opus" })).toBe(false)
    expect(allowed({ fallback: "claude-opus-5-5" })).toBe(false)
  })
})

describe("a launch that does not run on the root's own model", () => {
  test.each(["sonnet", "haiku", "fable", "claude-sonnet-5-5", "sonnet[1m]"])(
    "is let through for the built-in type with model %s",
    (model) => {
      expect(allowed({ model })).toBe(true)
    },
  )

  test("is let through for a specialist with no model, which runs on its agent file's model", () => {
    for (const root of ["opus", "sonnet", "haiku", undefined]) {
      expect(allowed({ type: "holyagent:worker-implementation", root })).toBe(true)
      expect(allowed({ type: "holyagent:explorer-map", root })).toBe(true)
    }
  })

  test("is let through for a specialist given exactly its routed model, even the root's", () => {
    expect(
      allowed({ type: "holyagent:worker-implementation", model: "sonnet", root: "sonnet" }),
    ).toBe(true)
    expect(
      allowed({ type: "holyagent:explorer-map", model: "claude-haiku-5-5", root: "haiku" }),
    ).toBe(true)
  })

  test("never enforces the route table: any model but the root's is the root's to choose", () => {
    expect(allowed({ type: "holyagent:worker-implementation", model: "haiku" })).toBe(true)
    expect(allowed({ type: "holyagent:explorer-map", model: "sonnet", root: "sonnet" })).toBe(false)
    expect(allowed({ type: "holyagent:explorer-map", model: "opus", root: "sonnet" })).toBe(true)
    expect(allowed({ type: "holyagent:reviewer-code", model: "fable", root: "opus" })).toBe(true)
  })

  test("is let through for a model that is not an alias of the root's, gateway names included", () => {
    expect(allowed({ model: "my-gateway-model", root: "my-other-model" })).toBe(true)
    expect(allowed({ model: "My-Gateway-Model", root: "my-gateway-model" })).toBe(false)
  })

  test("is let through for a type that is neither built in nor the plugin's and names no model", () => {
    // A project's own agent may pin a model in a file the guard does not read.
    expect(allowed({ type: "my-reviewer" })).toBe(true)
    expect(allowed({ type: "my-reviewer", root: undefined })).toBe(true)
    expect(allowed({ type: "my-reviewer", model: "opus" })).toBe(false)
  })

  test("is let through when CLAUDE_CODE_SUBAGENT_MODEL, which a built-in type runs on, is another", () => {
    expect(allowed({ fallback: "haiku" })).toBe(true)
    expect(allowed({ fallback: "inherit" })).toBe(false)
  })

  test("still refuses Explore and Plan with no model when only CLAUDE_CODE_SUBAGENT_MODEL is set", () => {
    expect(allowed({ type: "Explore", fallback: "haiku" })).toBe(false)
    expect(allowed({ type: "Plan", fallback: "haiku" })).toBe(false)
    expect(allowed({ type: "Explore", model: "haiku", fallback: "haiku" })).toBe(true)
  })
})

describe("the root's model is unknown", () => {
  test("an explicit model is let through, since there is nothing to compare it with", () => {
    for (const model of ["opus", "sonnet", "claude-opus-5-5", "anything"])
      expect(allowed({ root: undefined, model })).toBe(true)
    expect(
      allowed({ root: undefined, type: "holyagent:worker-implementation", model: "opus" }),
    ).toBe(true)
  })

  test("a built-in type with no model is still refused", () => {
    expect(allowed({ root: undefined })).toBe(false)
  })
})

describe("the exception line", () => {
  const withLine = (text: string) => `Review the change.\n${text}\nThen report.`

  test("lets a launch through when a line starts with it and gives a reason", () => {
    for (const prompt of [
      withLine("Same model because: the reviewer needs the root's full context."),
      "Same model because: the task is small.",
      withLine("  Same model because:\tindented and tabbed reasons count"),
      withLine("Same model because:no space is needed"),
      `Do it.\r\nSame model because: windows line endings\r\nthen more`,
    ]) {
      expect(hasExceptionLine(prompt)).toBe(true)
      expect(allowed({ prompt })).toBe(true)
      expect(allowed({ prompt, model: "opus" })).toBe(true)
      expect(allowed({ prompt, model: "inherit", type: "holyagent:worker-implementation" })).toBe(
        true,
      )
    }
  })

  test.each([
    ["no reason", withLine("Same model because:")],
    ["a blank reason", withLine("Same model because:   ")],
    ["the reason on the next line", "Same model because:\nthe task is small"],
    ["a line that does not start with it", "Note: Same model because: it fits"],
    ["another wording", "Same model since: it fits"],
    ["nothing", "Look at the parser."],
  ])("does not count %s", (_name, prompt) => {
    expect(hasExceptionLine(prompt)).toBe(false)
    expect(allowed({ prompt })).toBe(false)
  })

  test("does not count a prompt that is not text", () => {
    for (const prompt of [undefined, null, 7, { text: "Same model because: x" }])
      expect(hasExceptionLine(prompt)).toBe(false)
  })

  test("is taught by every refusal", () => {
    expect(refused()).toContain(`add a line starting "${EXCEPTION_LINE}" followed by the reason`)
    expect(sameModelRefusal("Subject.", "Instead.")).toStartWith("Subject. Instead. ")
  })
})

describe("modelKey", () => {
  test("is the family an alias or an id names, else the lowercased text", () => {
    expect(modelKey("claude-opus-5-5")).toBe("opus")
    expect(modelKey("us.anthropic.claude-sonnet-5-5-v1:0")).toBe("sonnet")
    expect(modelKey("haiku[1m]")).toBe("haiku")
    expect(modelKey("claude-fable-5-2")).toBe("fable")
    expect(modelKey(" Gpt-5 ")).toBe("gpt-5")
  })

  test("is nothing for what is not a plausible model text", () => {
    for (const value of [undefined, null, 5, {}, "", "  ", "two words", "x".repeat(101), "a\nb"])
      expect(modelKey(value)).toBeUndefined()
  })
})

describe("the record of the root's model", () => {
  test("a session's model is read back as its family", async () => {
    await Effect.runPromise(recordRootModel("session-record-1", "claude-opus-5-5"))
    expect(await Effect.runPromise(rootModelOf("session-record-1"))).toBe("opus")
    expect(await Effect.runPromise(rootModelOf("session-record-other"))).toBeUndefined()
  })

  test("a later record replaces the earlier one", async () => {
    await Effect.runPromise(recordRootModel("session-record-2", "opus"))
    await Effect.runPromise(recordRootModel("session-record-2", "claude-sonnet-5-5"))
    expect(await Effect.runPromise(rootModelOf("session-record-2"))).toBe("sonnet")
  })

  test("a missing or implausible model leaves the record as it was", async () => {
    await Effect.runPromise(recordRootModel("session-record-3", "haiku"))
    for (const model of [undefined, null, 7, "", "two words"])
      await Effect.runPromise(recordRootModel("session-record-3", model))
    expect(await Effect.runPromise(rootModelOf("session-record-3"))).toBe("haiku")
  })

  test("an id that is not a safe file name is neither recorded nor read", async () => {
    for (const id of [undefined, "", "..", "../escape", "a/b", "x".repeat(81)]) {
      await Effect.runPromise(recordRootModel(id, "opus"))
      expect(await Effect.runPromise(rootModelOf(id))).toBeUndefined()
    }
  })

  test("is kept in a private folder of the temporary folder, never in the project", async () => {
    await Effect.runPromise(recordRootModel("session-record-4", "opus"))
    const folders = (await readdir(scratch)).filter((name) => name.startsWith("holyagent-models-"))
    expect(folders).toHaveLength(1)
    const folder = join(scratch, folders[0] ?? "")
    expect(await readdir(folder)).toContain("session-record-4")
    if (process.platform !== "win32") expect((await lstat(folder)).mode & 0o077).toBe(0)
  })
})

/** A payload as the host sends it; the fields a test does not name are left out. */
const payload = (fields: Record<string, unknown>): typeof Payload.Type =>
  fields as typeof Payload.Type

const agentCall = (session: string, input: Record<string, unknown>, more = {}) =>
  payload({
    session_id: session,
    hook_event_name: "PreToolUse",
    tool_name: "Agent",
    tool_input: { prompt: "Look at the parser.", description: "look", ...input },
    ...more,
  })

const reply = (call: typeof Payload.Type, env: Record<string, string> = {}) =>
  Effect.runPromise(modelGuardReply(call, env))

describe("the model-guard hook", () => {
  test("refuses with a deny decision the model reads, and adds no context", async () => {
    await Effect.runPromise(
      recordSessionModel(payload({ session_id: "hook-1", model: "claude-opus-5-5" })),
    )
    const stdout = await reply(agentCall("hook-1", { subagent_type: "general-purpose" }))
    expect(stdout.endsWith("\n")).toBe(true)
    const { hookSpecificOutput } = JSON.parse(stdout) as {
      hookSpecificOutput: Record<string, string>
    }
    expect(Object.keys(hookSpecificOutput).toSorted()).toEqual([
      "hookEventName",
      "permissionDecision",
      "permissionDecisionReason",
    ])
    expect(hookSpecificOutput).toMatchObject({
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
    })
    expect(hookSpecificOutput["permissionDecisionReason"]).toContain("your own model (opus)")
  })

  test("says nothing for a launch it lets through, so the permission flow is untouched", async () => {
    await Effect.runPromise(recordSessionModel(payload({ session_id: "hook-2", model: "opus" })))
    for (const input of [
      { subagent_type: "general-purpose", model: "sonnet" },
      { subagent_type: "holyagent:worker-implementation" },
      { subagent_type: "holyagent:explorer-map", model: "haiku" },
      { subagent_type: "general-purpose", prompt: "Same model because: it needs my context." },
    ])
      expect(await reply(agentCall("hook-2", input))).toBe("")
  })

  test("follows the model the session switches to", async () => {
    await Effect.runPromise(recordSessionModel(payload({ session_id: "hook-3", model: "opus" })))
    const sonnet = agentCall("hook-3", { subagent_type: "general-purpose", model: "sonnet" })
    expect(await reply(sonnet)).toBe("")
    const switched = await reply(
      payload({
        session_id: "hook-3",
        hook_event_name: "PostModelSwitch",
        from_model: "claude-opus-5-5",
        to_model: "claude-sonnet-5-5",
      }),
    )
    expect(switched).toBe("")
    expect(JSON.parse(await reply(sonnet))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    })
    expect(
      await reply(agentCall("hook-3", { subagent_type: "general-purpose", model: "opus" })),
    ).toBe("")
  })

  test("keeps the recorded model when a start names none", async () => {
    await Effect.runPromise(recordSessionModel(payload({ session_id: "hook-4", model: "sonnet" })))
    await Effect.runPromise(recordSessionModel(payload({ session_id: "hook-4" })))
    await Effect.runPromise(recordSessionModel(payload({ session_id: "hook-4", model: 12 })))
    expect(await Effect.runPromise(rootModelOf("hook-4"))).toBe("sonnet")
  })

  test("with no recorded model lets an explicit model through and still refuses the default", async () => {
    expect(await reply(agentCall("hook-unrecorded", { model: "opus" }))).toBe("")
    expect(
      await reply(agentCall("hook-unrecorded", { subagent_type: "holyagent:reviewer-code" })),
    ).toBe("")
    expect(JSON.parse(await reply(agentCall("hook-unrecorded", {})))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    })
    // A payload with no usable session id has no record either.
    expect(await reply(agentCall("../escape", { model: "opus" }))).toBe("")
  })

  test("reads CLAUDE_CODE_SUBAGENT_MODEL from the hook's environment", async () => {
    await Effect.runPromise(recordSessionModel(payload({ session_id: "hook-5", model: "opus" })))
    const call = agentCall("hook-5", { subagent_type: "general-purpose" })
    expect(await reply(call, { CLAUDE_CODE_SUBAGENT_MODEL: "haiku" })).toBe("")
    expect(await reply(call, { CLAUDE_CODE_SUBAGENT_MODEL: "opus" })).not.toBe("")
  })

  test("says nothing for any other tool or event, and for a call a subagent makes", async () => {
    await Effect.runPromise(recordSessionModel(payload({ session_id: "hook-6", model: "opus" })))
    expect(
      await reply(
        payload({
          session_id: "hook-6",
          tool_name: "Bash",
          tool_input: { command: "ls", subagent_type: "general-purpose" },
        }),
      ),
    ).toBe("")
    expect(await reply(payload({ session_id: "hook-6" }))).toBe("")
    // A subagent's own model is not the session's, so its calls are not compared with it.
    expect(await reply(agentCall("hook-6", {}, { agent_id: "agent-1" }))).toBe("")
    expect(
      await reply(
        payload({
          session_id: "hook-6",
          agent_id: "agent-1",
          hook_event_name: "PostModelSwitch",
          to_model: "sonnet",
        }),
      ),
    ).toBe("")
    expect(await Effect.runPromise(rootModelOf("hook-6"))).toBe("opus")
  })
})
