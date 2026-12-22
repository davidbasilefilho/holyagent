import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { assignment, intent, makeContext } from "@holyagent/core"
import { Effect } from "effect"

import { fillPackageRoot } from "../../../runtime/src/pi/bun-flags.ts"
import {
  LAUNCH_RECORD_MS,
  type LaunchRecordOptions,
  registerLaunchRecord,
} from "../src/launch-record.ts"
import { removeTemporary } from "./temp-folder.ts"

type Handler = (event: unknown, ctx: unknown) => unknown

let project: string
beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "holyagent-pi-launch-"))
})
afterEach(() => removeTemporary(project))

const env = () => ({ HOME: project })

const stateOf = (directory: string) =>
  Effect.runPromise(
    makeContext({
      cwd: directory,
      env: { HOME: directory },
      host: "pi",
      authorize: () => true,
      deferRouting: true,
    }),
  )

/** A project holding an Intent and one dispatched (Running, not yet recorded) Assignment. */
const dispatched = async () => {
  const context = await stateOf(project)
  await Effect.runPromise(intent.create(context, { objective: "Ship it" }))
  const started = await Effect.runPromise(
    assignment.dispatch(context, {
      roleTask: "Reviewer.testing",
      objective: "Check the parser",
      criteria: [{ text: "covered", blocking: true, dimension: "tests" }],
    }),
  )
  return { id: started.assignment.id, prompt: started.prompt, agent: started.agent, context }
}

const agentOf = async (context: Awaited<ReturnType<typeof stateOf>>, id: string) =>
  (await Effect.runPromise(assignment.show(context, { id }))).specialist?.agentId

/** The launch tool's handler of `tool_result`, registered on a stand-in for Pi's API. */
const register = (
  options: Partial<LaunchRecordOptions> = {},
  cwd = project,
  session: Readonly<Record<string, unknown>> = {},
) => {
  const handlers: Array<Handler> = []
  registerLaunchRecord(
    {
      on: (name: string, handler: Handler) => {
        if (name === "tool_result") handlers.push(handler)
        return () => undefined
      },
    } as unknown as ExtensionAPI,
    {
      env: env(),
      isChild: () => false,
      off: () => false,
      fill: (text) => text,
      ...options,
    },
  )
  return {
    count: handlers.length,
    emit: async (event: unknown) => await handlers[0]?.(event, { cwd, ...session }),
  }
}

const TEXT = { type: "text", text: "Agent started in background.\nAgent ID: abc123" }

/** What the subagent package's `Agent` tool returns for a background launch and a finished one. */
const launched = (
  prompt: string,
  type: string | undefined,
  details: unknown = { status: "background", agentId: "abc123" },
  rest: Record<string, unknown> = {},
) => ({
  type: "tool_result",
  toolName: "agent",
  toolCallId: "call-1",
  input: { prompt, ...(type === undefined ? {} : { subagent_type: type }) },
  content: [TEXT],
  details,
  isError: false,
  ...rest,
})

const line = (id: string, agentId: string) => `holyagent: recorded agent ${agentId} for ${id}.`

describe("the launch record", () => {
  test("registers one handler, for the result of a tool call", () => {
    expect(register().count).toBe(1)
  })

  test("records the launched agent as pi:<id> and says so in the result, for a background and a finished launch", async () => {
    const { id, prompt, agent, context } = await dispatched()
    expect(await agentOf(context, id)).toBeUndefined()
    const { emit } = register()
    expect(await emit(launched(prompt, agent))).toEqual({
      content: [TEXT, { type: "text", text: line(id, "pi:abc123") }],
    })
    expect(await agentOf(context, id)).toBe("pi:abc123")
    // The name the tool is given in the other case, and the result of a foreground run.
    expect(
      await emit(
        launched(prompt, agent, { status: "completed", agentId: "def456" }, { toolName: "Agent" }),
      ),
    ).toEqual({ content: [TEXT, { type: "text", text: line(id, "pi:def456") }] })
    expect(await agentOf(context, id)).toBe("pi:def456")
    // The agent type is read as the launch gate reads it, and the plugin namespace is optional.
    for (const type of [" REVIEWER-TESTING ", `holyagent:${agent}`])
      expect(await emit(launched(prompt, type))).toEqual({
        content: [TEXT, { type: "text", text: line(id, "pi:abc123") }],
      })
  })

  // The package's `thinking` is the effort a launch ran at. A launch that passes none, or
  // something that is not a level, is recorded at the effort of the role's row in Pi's route table.
  test.each([
    ["medium", "medium"],
    [" LOW ", "low"],
    ["minimal", "minimal"],
    [undefined, "high"],
    ["turbo", "high"],
  ] as const)("records the effort of the launch (thinking %p) as %p", async (thinking, effort) => {
    const { id, prompt, agent, context } = await dispatched()
    const { emit } = register()
    const event = launched(prompt, agent)
    await emit({
      ...event,
      input: { ...event.input, ...(thinking === undefined ? {} : { thinking }) },
    })
    expect(await agentOf(context, id)).toBe("pi:abc123")
    expect((await Effect.runPromise(assignment.show(context, { id }))).specialist?.effort).toBe(
      effort,
    )
  })

  test("records the model the launch passed, else the role's route", async () => {
    const { id, prompt, agent, context } = await dispatched()
    const { emit } = register()
    const event = launched(prompt, agent)
    const ran = async () => (await Effect.runPromise(assignment.show(context, { id }))).specialist
    await emit(event)
    expect(await ran()).toMatchObject({ host: "pi", model: "kimi-coding/kimi-for-coding" })
    // Another launch of the Assignment replaces the first.
    const second = launched(prompt, agent, { status: "background", agentId: "def456" })
    await emit({ ...second, input: { ...second.input, model: "zai/glm-5.4", thinking: "max" } })
    expect(await ran()).toMatchObject({ host: "pi", model: "zai/glm-5.4", effort: "max" })
  })

  test("records the session's model and thinking for a launch that passed none", async () => {
    const { id, prompt, agent, context } = await dispatched()
    const { emit } = register({}, project, {
      model: { provider: "zai", id: "glm-5.4" },
      thinkingLevel: "medium",
    })
    await emit(launched(prompt, agent))
    expect((await Effect.runPromise(assignment.show(context, { id }))).specialist).toMatchObject({
      host: "pi",
      model: "zai/glm-5.4",
      effort: "medium",
    })
  })

  test("a launch without the dispatch marker records nothing", async () => {
    const { id, prompt, agent, context } = await dispatched()
    const { emit } = register()
    // Only the first line counts: a prompt that merely names the Assignment is not a dispatched one.
    for (const other of [
      "Review the parser.",
      `Please look at ${id}.\n${prompt}`,
      prompt.replace("Role:", "Roll:"),
    ])
      expect(await emit(launched(other, agent))).toBeUndefined()
    expect(await emit(launched(undefined as unknown as string, agent))).toBeUndefined()
    expect(await agentOf(context, id)).toBeUndefined()
  })

  test("a resume, a failed launch, another tool, a specialist's session and a switched-off HolyAgent are left alone", async () => {
    const { id, prompt, agent, context } = await dispatched()
    const { emit } = register()
    const cases: ReadonlyArray<unknown> = [
      // The resumed agent is recorded by hand, as a Claude SendMessage is.
      { ...launched(prompt, agent), input: { prompt, resume: "abc123" } },
      launched(prompt, agent, undefined, { isError: true }),
      launched(prompt, agent, undefined, { toolName: "bash" }),
      launched(prompt, agent, undefined, { toolName: "subagent_workflow" }),
    ]
    for (const event of cases) expect(await emit(event)).toBeUndefined()
    for (const options of [{ isChild: () => true }, { off: () => true }])
      expect(await register(options).emit(launched(prompt, agent))).toBeUndefined()
    expect(await agentOf(context, id)).toBeUndefined()
  })

  test("hands the step back, as the Claude hook does, when the launch cannot be recorded", async () => {
    const { id, prompt, agent, context } = await dispatched()
    const { emit } = register()
    const text = async (event: unknown) => {
      const result = (await emit(event)) as { content: ReadonlyArray<{ text: string }> }
      expect(result.content).toHaveLength(2)
      return result.content[1]?.text ?? ""
    }
    // The agent type is not the one the Assignment was dispatched to: recording by hand would bind
    // the wrong agent, so the root dispatches again.
    for (const wrong of ["reviewer-code", "general-purpose", undefined]) {
      const note = await text(launched(prompt, wrong))
      expect(note).toStartWith(`holyagent: could not record the launch of ${id} (AgentMismatch).`)
      expect(note).toContain("dispatch the Assignment again")
      expect(note).not.toContain("assignment record")
    }
    // The result named no usable agent id: the root records by hand, with the Pi form of the id.
    for (const details of [{}, null, { agentId: "" }, { agentId: "a b; rm -rf /" }]) {
      const note = await text(launched(prompt, agent, details))
      expect(note).toStartWith(`holyagent: could not record the launch of ${id} (AgentIdMissing).`)
      expect(note).toContain(
        `holyagent-cli assignment record ${id} --agent pi:<agent-id>\` yourself.`,
      )
      expect(note).toContain(
        `If the launch failed, run \`holyagent-cli assignment record ${id} --failed\` instead.`,
      )
      expect(note).not.toContain("rm -rf")
    }
    // The Assignment is not the project's: the same texts as the hook.
    const unknown = prompt.replace(id, "assignment-0000000000-zzzz")
    const lost = await text(launched(unknown, agent))
    expect(lost).toContain(
      "could not record the launch of assignment-0000000000-zzzz (UnknownRecord)",
    )
    expect(lost).toContain("Check the id with `holyagent-cli assignment list --all`.")
    // It is no longer Running, so recording cannot succeed on a retry either.
    await Effect.runPromise(assignment.record(context, { id, failed: true }))
    const refused = await text(launched(prompt, agent))
    expect(refused).toContain(`could not record the launch of ${id} (InvalidTransition)`)
    expect(refused).toContain("Check the Assignment with `holyagent-cli assignment show`")
    expect(refused).not.toContain("assignment record")
    expect(await agentOf(context, id)).toBeUndefined()
  })

  test("a project with no state folder gets the hand-back and no folder", async () => {
    const bare = await mkdtemp(join(tmpdir(), "holyagent-pi-launch-bare-"))
    try {
      const marker =
        "Role: Reviewer.testing (reviewer-testing). Assignment: assignment-0mg8k2x1a-0001.\nRead the brief."
      const { emit } = register({ env: { HOME: bare } }, bare)
      const result = (await emit(launched(marker, "reviewer-testing"))) as {
        content: ReadonlyArray<{ text: string }>
      }
      expect(result.content[1]?.text).toContain(
        "could not record the launch of assignment-0mg8k2x1a-0001 (StateFolderMissing)",
      )
      expect(await readdir(bare)).toEqual([])
    } finally {
      await removeTemporary(bare)
    }
  })

  test("the hand-back names the installed CLI as the root's own text does", async () => {
    const { id, prompt, agent } = await dispatched()
    const root = join(project, "package")
    await mkdir(root)
    const { emit } = register({ fill: (text) => fillPackageRoot(text, root) })
    const result = (await emit(launched(prompt, agent, {}))) as {
      content: ReadonlyArray<{ text: string }>
    }
    const note = result.content[1]?.text ?? ""
    expect(note).not.toContain("`holyagent-cli ")
    expect(note).toContain(`${root.replaceAll("\\", "/")}/scripts/holyagent-cli.js`)
    expect(note).toContain(`assignment record ${id} --agent pi:<agent-id>`)
  })

  test("a recording that is not done in time is handed back like any failure", async () => {
    const { id, prompt, agent, context } = await dispatched()
    const { emit } = register({ waitMs: 0 })
    const result = (await emit(launched(prompt, agent))) as {
      content: ReadonlyArray<{ text: string }>
    }
    const note = result.content[1]?.text ?? ""
    expect(note).toStartWith(`holyagent: could not record the launch of ${id} (TimeoutError).`)
    expect(note).toContain(`assignment record ${id} --agent pi:abc123\` yourself.`)
    expect(LAUNCH_RECORD_MS).toBeGreaterThan(0)
    expect(await agentOf(context, id)).toBeUndefined()
  })
})
