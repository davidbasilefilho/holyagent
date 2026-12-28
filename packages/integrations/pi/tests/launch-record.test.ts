import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { assignment, intent, makeContext } from "@holyagent/core"
import { Effect } from "effect"

import { type LaunchRecordOptions, registerLaunchRecord } from "../src/launch-record.ts"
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

describe("the launch record", () => {
  test("records the launched agent as pi:<id> and leaves the result as it was, for a background and a finished launch", async () => {
    const { id, prompt, agent, context } = await dispatched()
    expect(await agentOf(context, id)).toBeUndefined()
    const { emit } = register()
    expect(await emit(launched(prompt, agent))).toBeUndefined()
    expect(await agentOf(context, id)).toBe("pi:abc123")
    // The name the tool is given in the other case, and the result of a foreground run.
    expect(
      await emit(
        launched(prompt, agent, { status: "completed", agentId: "def456" }, { toolName: "Agent" }),
      ),
    ).toBeUndefined()
    expect(await agentOf(context, id)).toBe("pi:def456")
    // The agent type is read as the launch gate reads it, and the plugin namespace is optional.
    for (const type of [" REVIEWER-TESTING ", `holyagent:${agent}`])
      expect(await emit(launched(prompt, type))).toBeUndefined()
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
    // the wrong agent, so the note offers only the way back.
    for (const wrong of ["default-writer", "general-purpose", undefined]) {
      const note = await text(launched(prompt, wrong))
      expect(note).toStartWith(`Could not record \`${id}\``)
      expect(note).toContain(`assignment record ${id} --failed`)
      expect(note).not.toContain("--agent")
    }
    // The result named no usable agent id: the root records by hand, with the Pi form of the id.
    for (const details of [{}, null, { agentId: "" }, { agentId: "a b; rm -rf /" }]) {
      const note = await text(launched(prompt, agent, details))
      expect(note).toContain(`holyagent-cli assignment record ${id} --agent pi:<agent-id>\``)
      expect(note).not.toContain("rm -rf")
    }
    // The Assignment is not the project's: the same text as the hook.
    const unknown = prompt.replace(id, "assignment-0000000000-zzzz")
    expect(await text(launched(unknown, agent))).toContain(
      "Could not record `assignment-0000000000-zzzz`",
    )
    // It is no longer Running, so recording cannot succeed on a retry either.
    await Effect.runPromise(assignment.record(context, { id, failed: true }))
    expect(await text(launched(prompt, agent))).toContain(`Could not record \`${id}\``)
    expect(await agentOf(context, id)).toBeUndefined()
  })

  test("a project with no state folder gets the hand-back and no folder", async () => {
    const bare = await mkdtemp(join(tmpdir(), "holyagent-pi-launch-bare-"))
    try {
      const marker =
        "Role: Reviewer.testing (default-reader). Assignment: assignment-0mg8k2x1a-0001.\nRead the brief."
      const { emit } = register({ env: { HOME: bare } }, bare)
      const result = (await emit(launched(marker, "default-reader"))) as {
        content: ReadonlyArray<{ text: string }>
      }
      expect(result.content[1]?.text).toContain("no .holyagent folder")
      expect(await readdir(bare)).toEqual([])
    } finally {
      await removeTemporary(bare)
    }
  })
})
