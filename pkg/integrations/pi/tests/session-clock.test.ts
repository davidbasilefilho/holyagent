import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

import { registerSessionClock } from "../src/session-clock.ts"

type Handler = (event: unknown, ctx: unknown) => unknown

const START = Date.parse("2026-12-27T17:00:00Z")
const minutes = (count: number) => START + count * 60_000
beforeEach(() => setSystemTime(START))
afterEach(() => setSystemTime())

const reply = { type: "message", timestamp: new Date(START).toISOString() }
const asked = { ...reply, message: { role: "user", content: "Why?" } }
const said = (...content: ReadonlyArray<unknown>) => ({
  ...reply,
  message: { role: "assistant", content },
})

/** The clock's handlers on a stand-in for Pi's API, for a session whose last reply was at START. */
const session = (
  off = false,
  draws = false,
  branch: ReadonlyArray<unknown> = [
    said(),
    { ...asked, timestamp: new Date(minutes(60)).toISOString() },
  ],
) => {
  const handlers = new Map<string, Handler>()
  registerSessionClock(
    {
      on: (name: string, handler: Handler) => handlers.set(name, handler),
    } as never as ExtensionAPI,
    {
      off: () => off,
      draws: () => draws,
      notice: (content) => ({ customType: "notice", content, display: true }),
    },
  )
  const ctx = { sessionManager: { getBranch: () => branch } }
  const fire = (name: string, event: unknown = {}) => handlers.get(name)?.(event, ctx)
  const call = (toolCallId: string, tookMinutes: number, parentToolCallId?: string) => {
    setSystemTime(START)
    fire("tool_execution_start", { toolCallId, parentToolCallId })
    setSystemTime(minutes(tookMinutes))
    const content = [{ type: "text", text: "output" }]
    const result = fire("tool_result", { toolCallId, content }) as
      | { content: ReadonlyArray<{ text: string }> }
      | undefined
    return result?.content.map(({ text }) => text)
  }
  return { fire, call }
}

test("says how long the person was away, and nothing after a short wait", () => {
  const { fire } = session()
  setSystemTime(minutes(4))
  expect(fire("before_agent_start")).toBeUndefined()
  setSystemTime(minutes(185))
  expect(fire("before_agent_start")).toMatchObject({
    message: { content: expect.stringContaining("3 hours 5 minutes since last reply") },
  })
  expect(session(true).fire("before_agent_start")).toBeUndefined()
})

test("says at the end of a result how long a slow call took", () => {
  const { call } = session()
  expect(call("a", 1)).toBeUndefined()
  expect(call("b", 7)).toEqual(["output", expect.stringContaining("7 minutes")])
  // A script's own calls are inside the script's call.
  expect(call("g/1", 9, "g")).toBeUndefined()
})

test("counts the longer answers in T3 Code since the last one with a visual", () => {
  const long = { type: "text", text: "word ".repeat(100) }
  const drew = (name: string, code = "") => ({ type: "toolCall", name, arguments: { code } })
  const lineOf = (draws: boolean, ...branch: ReadonlyArray<unknown>) =>
    session(false, draws, branch).fire("before_agent_start")
  const twice = [asked, said(long), asked, said({ type: "text", text: "Yes." }), asked, said(long)]
  const told = { message: { content: expect.stringContaining("The last 2 longer answers") } }
  const byTool = said(drew("mcp__t3_code__html_render"))
  const byScript = said(drew("codemode", "await tools.mcp__t3_code__html_render({})"))

  expect(lineOf(true, asked, byTool, said(long), ...twice)).toMatchObject(told)
  expect(lineOf(false, ...twice)).toBeUndefined()
  expect(lineOf(true, ...twice, byScript)).toBeUndefined()
})
