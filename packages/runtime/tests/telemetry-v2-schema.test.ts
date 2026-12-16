import { describe, expect, test } from "bun:test"

import { Effect, Exit } from "effect"

import { buildSession, type BuildInput, type Pricer } from "../src/telemetry/v2/build.ts"
import {
  addDists,
  addHistograms,
  distOf,
  emptyHistogram,
  observe,
  quantileBound,
} from "../src/telemetry/v2/histogram.ts"
import {
  agentType,
  decodeSession,
  encodeSession,
  hookEvent,
  MAX_PROMPT_ROWS,
  type Session,
  sessionKey,
  toolKind,
} from "../src/telemetry/v2/session.ts"

const T0 = Date.parse("2026-12-01T10:00:00.000Z")
/** The ISO time `seconds` after the fixture's start. */
const at = (seconds: number): string => new Date(T0 + seconds * 1000).toISOString()

const tokens = (uncachedInput: number, cacheRead: number, cacheWrite: number, output: number) => ({
  uncachedInput,
  cacheRead,
  cacheWrite,
  output,
})

const request = (
  seconds: number,
  id: string,
  t: ReturnType<typeof tokens>,
  over: { model?: string; agent?: boolean; cacheWrite1h?: number } = {},
) => ({
  at: at(seconds),
  kind: "request" as const,
  id,
  model: over.model ?? "claude-opus-5-5",
  tokens: t,
  cacheWrite1h: over.cacheWrite1h ?? 0,
  agent: over.agent ?? false,
})

const input = (seconds: number, delivery: "idle" | "running" | "autonomous") => ({
  at: at(seconds),
  kind: "input" as const,
  delivery,
})

const stop = (seconds: number, durationMs?: number) => ({
  at: at(seconds),
  kind: "stop" as const,
  ...(durationMs === undefined ? {} : { durationMs }),
})

/** A price of one micro-dollar per token for the Opus model, nothing for any other. */
const pricer: Pricer = (event) =>
  event.model === "claude-opus-5-5"
    ? {
        status: "priced",
        costMicros:
          event.tokens.uncachedInput +
          event.tokens.cacheRead +
          event.tokens.cacheWrite +
          event.tokens.output,
        retrieved: "2026-12-10",
      }
    : { status: "unpriced", costMicros: 0 }

/**
 * The three delivery cases: a first prompt; a follow-up with one steering message inside it and an
 * autonomous turn after it stopped; a second follow-up. 4,000 tokens in the first prompt, 6,000 in
 * the steered follow-up (2,000 of them after the steering, 1,000 in the autonomous turn), 2,000 in
 * the last.
 */
const deliveryEvents: ReadonlyArray<unknown> = [
  input(0, "idle"),
  request(1, "r1", tokens(1000, 2000, 500, 500)),
  stop(4),
  input(100, "idle"),
  request(101, "r2", tokens(1000, 1000, 0, 1000)),
  input(102, "running"),
  request(103, "r3", tokens(500, 1000, 0, 500)),
  stop(110),
  input(500, "autonomous"),
  request(501, "r4", tokens(0, 800, 0, 200)),
  stop(505),
  input(900, "idle"),
  request(901, "r5", tokens(500, 1000, 0, 500)),
  stop(903),
]

const base = (over: Partial<BuildInput> = {}): BuildInput => ({
  harness: "claude",
  hostSessionId: "11111111-2222-3333-4444-555555555555",
  machine: "0123456789ab",
  environment: "local",
  os: "linux",
  versions: { holyagent: "0.5.1", host: "2.1.348" },
  collectedAt: at(1000),
  events: deliveryEvents,
  price: pricer,
  ...over,
})

const build = (over: Partial<BuildInput> = {}): Session => Effect.runSync(buildSession(base(over)))

const encoded = (session: Session): string => Effect.runSync(encodeSession(session))

const decodes = (text: string): boolean => Exit.isSuccess(Effect.runSyncExit(decodeSession(text)))

describe("the session file", () => {
  test("encodes and decodes to the same session, with sorted keys and the same bytes again", () => {
    const session = build()
    const text = encoded(session)
    const back = Effect.runSync(decodeSession(text))
    expect(back).toEqual(session)
    expect(encoded(back)).toBe(text)
    expect(text.endsWith("\n")).toBe(true)
  })

  test("refuses an extra key such as prompt text, at the top and inside a prompt row", () => {
    const json = JSON.parse(encoded(build())) as Record<string, unknown>
    expect(decodes(JSON.stringify(json))).toBe(true)
    expect(decodes(JSON.stringify({ ...json, prompt: "please fix the login page" }))).toBe(false)
    const rows = json.promptRows as Array<Record<string, unknown>>
    const withText = { ...json, promptRows: [{ ...rows[0], text: "hello" }, ...rows.slice(1)] }
    expect(decodes(JSON.stringify(withText))).toBe(false)
  })

  test("refuses a free-text tool name, an MCP server name and an unlisted agent type as keys", () => {
    const json = JSON.parse(encoded(build())) as Record<string, Record<string, unknown>>
    const counts = json.counts as Record<string, unknown>
    const withTool = { ...json, counts: { ...counts, toolCalls: { deploy_to_prod: 1 } } }
    expect(decodes(JSON.stringify(withTool))).toBe(false)
    const withMcp = { ...json, counts: { ...counts, toolCalls: { mcp__private_server__x: 1 } } }
    expect(decodes(JSON.stringify(withMcp))).toBe(false)
    const listed = { ...json, counts: { ...counts, toolCalls: { mcp: 1, shell: 2 } } }
    expect(decodes(JSON.stringify(listed))).toBe(true)
    const agents = json.agents as Record<string, unknown>
    const withAgent = {
      ...json,
      agents: { ...agents, spawned: 1, unfinished: 1, byType: { "my-secret-agent": 1 } },
    }
    expect(decodes(JSON.stringify(withAgent))).toBe(false)
  })

  test("refuses a model key that is not shaped like a model id and a broken domain rule", () => {
    const json = JSON.parse(encoded(build())) as Record<string, unknown>
    const models = json.models as Record<string, unknown>
    const usage = models["claude-opus-5-5"]
    expect(decodes(JSON.stringify({ ...json, models: { "fix the bug please": usage } }))).toBe(
      false,
    )
    const mainUsage = json.mainUsage as Record<string, number>
    const broken = { ...json, mainUsage: { ...mainUsage, output: (mainUsage.output ?? 0) + 1 } }
    expect(decodes(JSON.stringify(broken))).toBe(false)
  })

  test("refuses a file over 512 KiB", () => {
    const text = encoded(build())
    expect(decodes(text + " ".repeat(512 * 1024))).toBe(false)
  })
})

describe("closed vocabularies", () => {
  test("an MCP tool is mcp, a known tool its kind, any other name other", () => {
    expect(toolKind("mcp__x__y")).toBe("mcp")
    expect(toolKind("mcp__private-server__read_secrets")).toBe("mcp")
    expect(toolKind("Bash")).toBe("shell")
    expect(toolKind("bash")).toBe("shell")
    expect(toolKind("exec_command")).toBe("shell")
    expect(toolKind("apply_patch")).toBe("edit")
    expect(toolKind("deploy_to_prod")).toBe("other")
    expect(toolKind("constructor")).toBe("other")
  })

  test("an unknown agent type is other; HolyAgent and host types keep their name", () => {
    expect(agentType("my-secret-agent")).toBe("other")
    expect(agentType("holyagent:default-writer")).toBe("default-writer")
    expect(agentType("worker-implementation-screen")).toBe("worker-implementation")
    expect(agentType("Explore")).toBe("explore")
    expect(agentType("general-purpose")).toBe("general-purpose")
  })

  test("hook events of every host map to one spelling, else other", () => {
    expect(hookEvent("UserPromptSubmit")).toBe("userPromptSubmit")
    expect(hookEvent("session_start")).toBe("sessionStart")
    expect(hookEvent("input")).toBe("userPromptSubmit")
    expect(hookEvent("my custom hook")).toBe("other")
  })

  test("buildSession records an MCP tool as mcp and an unknown agent as other", () => {
    const session = build({
      events: [
        input(0, "idle"),
        { at: at(1), kind: "toolStart", id: "t1", tool: "mcp__acme-internal__query" },
        { at: at(3), kind: "toolEnd", id: "t1", error: false },
        { at: at(4), kind: "toolStart", id: "t2", tool: "deploy_to_prod" },
        { at: at(5), kind: "toolEnd", id: "t2", error: true },
        { at: at(6), kind: "agentStart", id: "a1", type: "acme-reviewer" },
        { at: at(9), kind: "agentEnd", id: "a1", outcome: "completed" },
        { at: at(10), kind: "agentStart", id: "a2", type: "holyagent:heavy-reader" },
        stop(12),
      ],
    })
    expect(session.counts.toolCalls).toEqual({ mcp: 1, other: 1 })
    expect(session.counts.toolErrors).toEqual({ other: 1 })
    expect(session.latency.toolByKind.mcp?.sumMs).toBe(2000)
    expect(session.agents).toEqual({
      spawned: 2,
      completed: 1,
      failed: 0,
      stopped: 0,
      unfinished: 1,
      byType: { other: 1, "heavy-reader": 1 },
    })
    expect(session.latency.agent?.sumMs).toBe(3000)
    const text = encoded(session)
    expect(text).not.toContain("acme")
    expect(text).not.toContain("deploy_to_prod")
  })
})

describe("privacy", () => {
  test("a sentinel in every free-text input never reaches the encoded file", () => {
    const S = "SENTINEL"
    const session = build({
      hostSessionId: `${S}-session-id`,
      events: [
        input(0, "idle"),
        request(1, `${S}-request`, tokens(10, 0, 0, 5), { model: `${S} prompt text /home/x` }),
        { at: at(2), kind: "toolStart", id: `${S}-tool-id`, tool: `${S}_tool` },
        { at: at(3), kind: "toolEnd", id: `${S}-tool-id`, error: false },
        { at: at(4), kind: "hook", event: `${S} hook`, durationMs: 40 },
        { at: at(5), kind: "agentStart", id: `${S}-agent-id`, type: `${S}-agent` },
        { at: at(6), kind: "agentEnd", id: `${S}-agent-id`, outcome: "failed" },
        input(7, "running"),
        stop(8),
      ],
      versions: { holyagent: "0.5.1", host: `${S} 1.0` },
    })
    const text = encoded(session)
    expect(text).not.toContain(S)
    expect(session.models).toHaveProperty("unknown")
    expect(session.versions.host).toBeUndefined()
  })

  test("an event with an extra field is refused before it is read", () => {
    const exit = Effect.runSyncExit(
      buildSession(base({ events: [{ ...input(0, "idle"), text: "the prompt" }] })),
    )
    expect(Exit.isFailure(exit)).toBe(true)
  })
})

describe("the session key", () => {
  test("is stable, differs per harness and holds no id", () => {
    const id = "11111111-2222-3333-4444-555555555555"
    const key = sessionKey("claude", id)
    expect(key).toMatch(/^[0-9a-f]{16}$/)
    expect(sessionKey("claude", id)).toBe(key)
    expect(sessionKey("pi", id)).not.toBe(key)
    expect(sessionKey("claude", `${id}0`)).not.toBe(key)
    expect(key).not.toContain("11111111")
    expect(build().key).toBe(key)
  })
})

describe("prompts", () => {
  test("tell the first prompt, steering, an autonomous turn and a later prompt apart", () => {
    const session = build()
    expect(session.prompts).toEqual({ first: 1, followUp: 2, steering: 1, autonomousTurns: 1 })
    expect(session.promptRows.map((row) => row.kind)).toEqual(["first", "followUp", "followUp"])
    const [first, steered, last] = session.promptRows
    expect(first?.steering).toBe(0)
    expect(steered?.steering).toBe(1)
    expect(steered?.autonomousTurns).toBe(1)
    // The steering's request and the autonomous turn's belong to the prompt in progress.
    expect(steered?.calls).toBe(3)
    expect(steered?.tokens).toEqual(tokens(1500, 2800, 0, 1700))
    expect(last?.calls).toBe(1)
  })

  test("count only active time: the wait before an autonomous turn and before the next prompt is in no prompt", () => {
    const session = build()
    expect(session.promptRows.map((row) => row.ms)).toEqual([4000, 10000 + 5000, 3000])
    expect(session.latency.prompt?.count).toBe(3)
    expect(session.latency.prompt?.sumMs).toBe(22000)
  })

  test("an exact duration on stop replaces the timestamps", () => {
    const session = build({
      events: [input(0, "idle"), request(1, "r", tokens(1, 0, 0, 1)), stop(9, 7500)],
    })
    expect(session.promptRows[0]?.ms).toBe(7500)
  })

  test("the totals of each kind leave steering out of the count, so a mean per prompt divides by prompts", () => {
    const session = build()
    const { first, followUp } = session.promptTotals
    expect(first.count).toBe(1)
    expect(followUp.count).toBe(2)
    expect(followUp.steering).toBe(1)
    const all = first.usage.uncachedInput + followUp.usage.uncachedInput
    const prompts = first.count + followUp.count
    expect(all / prompts).toBe((1000 + 1500 + 500) / 3)
    expect(prompts).toBe(session.prompts.first + session.prompts.followUp)
  })

  test("autonomous work before any prompt goes into usage but into no row", () => {
    const session = build({
      events: [
        input(0, "autonomous"),
        request(1, "r0", tokens(100, 0, 0, 10)),
        input(5, "idle"),
        request(6, "r1", tokens(10, 0, 0, 1)),
        stop(7),
      ],
    })
    expect(session.prompts).toEqual({ first: 1, followUp: 0, steering: 0, autonomousTurns: 1 })
    expect(session.usage.calls).toBe(2)
    expect(session.promptTotals.first.usage.calls).toBe(1)
  })

  test("a request copied by a resumed transcript counts once", () => {
    const session = build({
      events: [
        input(0, "idle"),
        request(1, "same", tokens(5, 0, 0, 5)),
        request(2, "same", tokens(5, 0, 0, 5)),
        stop(3),
      ],
    })
    expect(session.usage.calls).toBe(1)
  })

  test("keeps the first rows and counts the rest", () => {
    const events = Array.from({ length: MAX_PROMPT_ROWS + 2 }, (_, index) =>
      input(index * 10, "idle"),
    )
    const session = build({ events })
    expect(session.promptRows).toHaveLength(MAX_PROMPT_ROWS)
    expect(session.promptRowsDropped).toBe(2)
    expect(session.promptTotals.followUp.count).toBe(MAX_PROMPT_ROWS + 1)
  })
})

describe("usage and cost", () => {
  test("splits main thread and agents, sums priced cost exactly and never prices an unknown model as 0", () => {
    const session = build({
      events: [
        input(0, "idle"),
        request(1, "m", tokens(100, 200, 300, 400), { cacheWrite1h: 100 }),
        request(2, "a", tokens(10, 20, 30, 40), { agent: true }),
        request(3, "u", tokens(1, 1, 1, 1), { model: "mystery-model" }),
        stop(4),
      ],
    })
    expect(session.mainUsage.calls).toBe(2)
    expect(session.agentUsage.calls).toBe(1)
    expect(session.usage).toEqual({
      calls: 3,
      uncachedInput: 111,
      cacheRead: 221,
      cacheWrite: 331,
      cacheWrite1h: 100,
      output: 441,
      costMicros: 1000 + 100,
      pricedCalls: 2,
      partialCalls: 0,
      unpricedCalls: 1,
    })
    expect(session.models["mystery-model"]?.costMicros).toBe(0)
    expect(session.models["mystery-model"]?.unpricedCalls).toBe(1)
    expect(session.prices.retrieved).toBe("2026-12-10")
    // A prompt with an unpriced request stays out of the cost histogram.
    expect(session.histograms.promptCostMicros.counts.reduce((a, b) => a + b, 0)).toBe(0)
  })

  test("is final once idle for a day and open before", () => {
    expect(build().state).toBe("open")
    expect(build({ collectedAt: at(903 + 86_400) }).state).toBe("final")
  })
})

describe("histograms", () => {
  const h = (values: ReadonlyArray<number>) =>
    values.reduce((histogram, value) => observe(histogram, value), emptyHistogram("ms"))

  test("merge commutatively and associatively", () => {
    const a = h([50, 300, 9000])
    const b = h([100, 100, 4_000_000])
    const c = h([1500])
    expect(addHistograms(a, b)).toEqual(addHistograms(b, a))
    expect(addHistograms(addHistograms(a, b), c)).toEqual(addHistograms(a, addHistograms(b, c)))
    expect(addHistograms(addHistograms(a, b), c)).toEqual(
      h([50, 300, 9000, 100, 100, 4_000_000, 1500]),
    )
  })

  test("count inclusive upper bounds and overflow, and read percentiles as bucket bounds", () => {
    const histogram = h([100, 101, 3_600_001])
    expect(histogram.counts[0]).toBe(1)
    expect(histogram.counts[1]).toBe(1)
    expect(histogram.counts.at(-1)).toBe(1)
    expect(quantileBound(histogram, 0.5)).toBe(250)
    expect(quantileBound(histogram, 1)).toBeUndefined()
    expect(quantileBound(emptyHistogram("ms"), 0.5)).toBeNull()
    const ratio = observe(emptyHistogram("ratio"), 0.1 + 0.2)
    expect(ratio.counts[2]).toBe(1)
  })

  test("latencies merge their counts, sums, maxima and sources", () => {
    const merged = addDists(distOf(100, "transcript"), distOf(900, "rollout"))
    expect(merged.count).toBe(2)
    expect(merged.sumMs).toBe(1000)
    expect(merged.maxMs).toBe(900)
    expect(merged.sources).toEqual(["rollout", "transcript"])
  })
})
