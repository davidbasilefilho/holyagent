import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

import { registerSessionClock } from "../src/session-clock.ts"

type Handler = (event: unknown, ctx: unknown) => unknown

const START = Date.parse("2026-12-27T17:00:00Z")
const minutes = (count: number) => START + count * 60_000
beforeEach(() => setSystemTime(START))
afterEach(() => setSystemTime())

/** The clock's handlers on a stand-in for Pi's API, for a session whose last reply was at START. */
const session = (off = false) => {
  const handlers = new Map<string, Handler>()
  registerSessionClock(
    {
      on: (name: string, handler: Handler) => handlers.set(name, handler),
    } as never as ExtensionAPI,
    { off: () => off, notice: (content) => ({ customType: "notice", content, display: true }) },
  )
  const usage = { tokens: 4_000, contextWindow: 200_000, percent: 2 }
  const reply = { type: "message", timestamp: new Date(START).toISOString() }
  const ctx = {
    getContextUsage: () => usage,
    sessionManager: {
      getBranch: () => [
        { ...reply, message: { role: "assistant" } },
        { ...reply, timestamp: new Date(minutes(60)).toISOString(), message: { role: "user" } },
      ],
    },
  }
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
  return { fire, call, usage }
}

test("says how long the person was away, and nothing after a short wait", () => {
  const { fire } = session()
  setSystemTime(minutes(4))
  expect(fire("before_agent_start")).toBeUndefined()
  setSystemTime(minutes(185))
  expect(fire("before_agent_start")).toMatchObject({
    message: { content: expect.stringContaining("3 hours 5 minutes after your last reply") },
  })
  expect(session(true).fire("before_agent_start")).toBeUndefined()
})

test("says at the end of a result how long a slow call took and when the context fills by a step", () => {
  const { call, usage } = session()
  expect(call("a", 1)).toBeUndefined()
  expect(call("b", 7)).toEqual(["output", expect.stringContaining("this call took 7 minutes")])
  Object.assign(usage, { tokens: 42_000, percent: 21 })
  expect(call("c", 1)).toEqual([
    "output",
    expect.stringContaining("42k of the 200k tokens of context are used"),
  ])
  expect(call("d", 1)).toBeUndefined()
  // After a compaction the steps count again from where the context is.
  Object.assign(usage, { tokens: 10_000, percent: 5 })
  expect(call("e", 1)).toBeUndefined()
  Object.assign(usage, { tokens: 24_000, percent: 12 })
  expect(call("f", 1)).toHaveLength(2)
  // A script's own calls are inside the script's call.
  expect(call("g/1", 9, "g")).toBeUndefined()
})
