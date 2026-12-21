import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { classifySession, parseSession } from "./harness.ts"
import { decodeMetrics, encodeMetrics, IDLE_GAP_MS } from "./metrics.ts"

const line = (value: unknown) => `${JSON.stringify(value)}\n`

const usage = {
  input_tokens: 10,
  output_tokens: 20,
  cache_creation_input_tokens: 30,
  cache_read_input_tokens: 40,
}

const assistant = (id: string, model: string, tokens = usage, parent: string | null = null) =>
  line({
    type: "assistant",
    parent_tool_use_id: parent,
    message: { id, model, content: [{ type: "text", text: "SECRET ANSWER" }], usage: tokens },
  })

const result = (extra: Record<string, unknown> = {}) =>
  line({
    type: "result",
    subtype: "success",
    is_error: false,
    result: "SECRET FINAL TEXT",
    num_turns: 12,
    total_cost_usd: 10,
    duration_ms: 90_000,
    duration_api_ms: 60_000,
    usage,
    ...extra,
  })

const modelUsage = {
  "claude-opus": {
    inputTokens: 100,
    outputTokens: 200,
    cacheReadInputTokens: 4000,
    cacheCreationInputTokens: 300,
    costUSD: 8,
  },
  "claude-haiku": {
    inputTokens: 1,
    outputTokens: 2,
    cacheReadInputTokens: 30,
    cacheCreationInputTokens: 4,
    costUSD: 2,
  },
}

describe("what a session's stream measures", () => {
  test("the spend of every model counts, subagents' included, and the tokens are their sum", () => {
    const summary = parseSession(assistant("m1", "claude-opus") + result({ modelUsage }))
    expect(summary.metrics.models).toEqual({
      "claude-opus": {
        input: 100,
        output: 200,
        cacheCreation: 300,
        cacheRead: 4000,
        costUsd: 8,
        outputNotInStream: 200,
      },
      "claude-haiku": {
        input: 1,
        output: 2,
        cacheCreation: 4,
        cacheRead: 30,
        costUsd: 2,
        outputNotInStream: 2,
      },
    })
    // The result's own `usage` is the main thread's; the manifest records the whole session's.
    expect(summary.tokens).toEqual({ input: 101, output: 202, cacheCreation: 304, cacheRead: 4030 })
    expect(summary.metrics.tokens).toEqual(summary.tokens)
    expect(summary.metrics).toMatchObject({
      costUsd: 10,
      turns: 12,
      rootActiveMs: 90_000,
      apiMs: 60_000,
    })
    expect(classifySession(summary, { exitCode: 0, timedOut: false })).toMatchObject({
      tokens: { input: 101, output: 202, cacheCreation: 304, cacheRead: 4030 },
    })
  })

  test("a session that wrote no result is summed from its messages, each message once, with no cost", () => {
    const text =
      assistant("m1", "claude-opus") +
      assistant("m1", "claude-opus") +
      assistant("m2", "claude-opus") +
      assistant("s1", "claude-haiku", { ...usage, output_tokens: 5 }, "toolu_1")
    const metrics = parseSession(text).metrics
    expect(metrics.models["claude-opus"]).toEqual({
      input: 20,
      output: 40,
      cacheCreation: 60,
      cacheRead: 80,
      cacheCreation5m: 60,
      cacheCreation1h: 0,
      costUsd: null,
    })
    expect(metrics.models["claude-haiku"]?.output).toBe(5)
    expect(metrics.tokens.output).toBe(45)
    expect(metrics.costUsd).toBeNull()
  })

  test("a result with only a usage table (an older stream) keeps that table as the tokens", () => {
    expect(parseSession(result()).metrics.tokens).toEqual({
      input: 10,
      output: 20,
      cacheCreation: 30,
      cacheRead: 40,
    })
  })

  test("turns and active time sum over every result, while the cost and API time stay cumulative", () => {
    const metrics = parseSession(
      result({ num_turns: 80, duration_ms: 600, duration_api_ms: 500, total_cost_usd: 5 }) +
        result({ num_turns: 3, duration_ms: 20, duration_api_ms: 500, total_cost_usd: 5 }) +
        result({ num_turns: 2, duration_ms: 10, duration_api_ms: 520, total_cost_usd: 5.5 }),
    ).metrics
    expect(metrics).toMatchObject({
      turns: 85,
      rootActiveMs: 630,
      apiMs: 520,
      costUsd: 5.5,
      wakes: 2,
    })
  })

  test("wakes are the results after the first", () => {
    expect(parseSession(result() + result() + result()).metrics.wakes).toBe(2)
    expect(parseSession(result()).metrics.wakes).toBe(0)
    expect(parseSession("").metrics.wakes).toBe(0)
  })
})

const started = (taskId: string, extra: Record<string, unknown> = {}) =>
  line({
    type: "system",
    subtype: "task_started",
    task_id: taskId,
    task_type: "local_agent",
    subagent_type: "holyagent:default-writer",
    description: "SECRET TASK",
    prompt: "SECRET PROMPT",
    ...extra,
  })
const notified = (taskId: string, status: string) =>
  line({ type: "system", subtype: "task_notification", task_id: taskId, status, summary: "SECRET" })
const toolResult = (toolUseId: string, isError = false) =>
  line({
    type: "user",
    message: { content: [{ type: "tool_result", tool_use_id: toolUseId, is_error: isError }] },
  })

describe("subagents in the stream", () => {
  test("a background agent ends by its notification, a foreground one by its tool result", () => {
    const text =
      started("a", { tool_use_id: "toolu_a", is_backgrounded: true }) +
      toolResult("toolu_a") +
      started("b", { tool_use_id: "toolu_b", is_backgrounded: true }) +
      started("c", { tool_use_id: "toolu_c", is_backgrounded: true }) +
      started("d", { tool_use_id: "toolu_d", is_backgrounded: false, subagent_type: "Explore" }) +
      started("e", { tool_use_id: "toolu_e", is_backgrounded: false }) +
      started("f", { tool_use_id: "toolu_f", is_backgrounded: true }) +
      notified("a", "completed") +
      notified("b", "failed") +
      notified("c", "stopped") +
      toolResult("toolu_d") +
      toolResult("toolu_e", true)
    expect(parseSession(text).metrics.subagents).toEqual({
      spawned: 6,
      completed: 2,
      failed: 2,
      stopped: 1,
      unfinished: 1,
      byType: { "holyagent:default-writer": 5, Explore: 1 },
      resumed: 0,
      resumeFailed: 0,
    })
  })

  test("a shell task, a monitor and an ambient task are not agents, and an agent started again is a resume", () => {
    const text =
      started("sh", { task_type: "local_bash", subagent_type: undefined }) +
      started("amb", { ambient: true }) +
      started("again", { run_id: "r1" }) +
      notified("again", "completed") +
      started("again", { run_id: "r2" }) +
      notified("again", "failed")
    expect(parseSession(text).metrics.subagents).toMatchObject({
      spawned: 1,
      resumed: 1,
      completed: 0,
      failed: 1,
      unfinished: 0,
      byType: { "holyagent:default-writer": 1 },
    })
  })

  test("the same agent whose notification never comes is left unfinished", () => {
    const text =
      started("x", { is_backgrounded: true, tool_use_id: "toolu_x" }) + toolResult("toolu_x")
    expect(parseSession(text).metrics.subagents).toMatchObject({ spawned: 1, unfinished: 1 })
  })
})

describe("permission denials and idle gaps", () => {
  test("denials are counted by tool from the result, and from the events when there is none", () => {
    const fromResult = parseSession(
      result({
        permission_denials: [
          { tool_name: "Write", tool_use_id: "t1", tool_input: { file_path: "/SECRET/path" } },
          { tool_name: "Write", tool_use_id: "t2", tool_input: {} },
          { tool_name: "Bash", tool_use_id: "t3", tool_input: { command: "cat SECRET" } },
        ],
      }),
    ).metrics
    expect(fromResult.permissionDenials).toEqual({ total: 3, byTool: { Write: 2, Bash: 1 } })
    const fromEvents = parseSession(
      line({ type: "system", subtype: "permission_denied", tool_name: "Edit" }),
    ).metrics
    expect(fromEvents.permissionDenials).toEqual({ total: 1, byTool: { Edit: 1 } })
  })

  test("a silence of a minute or more in the stream is a gap, and the wait before the end counts", () => {
    const first = line({ type: "system", subtype: "init" })
    const second = line({ type: "assistant", message: {} })
    const third = line({
      type: "system",
      subtype: "task_notification",
      task_id: "x",
      status: "completed",
    })
    const text = first + second + third
    const sizes = [first, second, third].map((part) => Buffer.byteLength(part))
    const timing = {
      samples: [
        { atMs: 1000, bytes: sizes[0] ?? 0 },
        { atMs: 5000, bytes: (sizes[0] ?? 0) + (sizes[1] ?? 0) },
        { atMs: 5000 + 180_000, bytes: sizes.reduce((sum, size) => sum + size, 0) },
      ],
      endMs: 5000 + 180_000 + IDLE_GAP_MS + 5000,
    }
    expect(parseSession(text, timing).metrics.idle).toEqual({
      thresholdMs: IDLE_GAP_MS,
      gaps: 2,
      totalMs: 180_000 + IDLE_GAP_MS + 5000,
      longestMs: 180_000,
    })
    expect(parseSession(text).metrics.idle).toBeUndefined()
  })

  test("a stream that never goes quiet for a minute has no gap", () => {
    const text = line({ type: "system", subtype: "init" }) + result()
    const bytes = Buffer.byteLength(text)
    const metrics = parseSession(text, {
      samples: [{ atMs: 2000, bytes }],
      endMs: 30_000,
    }).metrics
    expect(metrics.idle).toMatchObject({ gaps: 0, totalMs: 0, longestMs: 0 })
  })
})

const writing = (id: string, name: string, input: Record<string, unknown>) =>
  line({
    type: "assistant",
    message: {
      id,
      model: "claude-opus",
      content: [{ type: "tool_use", id: `t-${id}`, name, input }],
      usage,
    },
  })

/** The stream of five visions, with the second one started before the first one's agent ends. */
const visionStream = () => {
  const parts = [
    assistant("m0", "claude-opus"),
    // Reads of a vision's route, and a write elsewhere, are no sign of the vision.
    writing("m1", "Read", { file_path: "/w/src/app/vision/3/page.tsx" }),
    writing("m2", "Write", { file_path: "/w/src/app/globals.css" }),
    writing("m3", "Write", { file_path: "/w/src/app/vision/1/page.tsx" }),
    line({ type: "system", subtype: "task_started", task_id: "a", subagent_type: "x" }),
    writing("m4", "Bash", { command: "mkdir -p src/app/vision/2 && echo done" }),
    line({ type: "system", subtype: "permission_denied", tool_name: "Bash" }),
    writing("m5", "Edit", { file_path: "/w/src/app/vision/1/page.tsx" }),
    writing("m6", "Write", { file_path: "/w/src/app/vision/9/page.tsx" }),
  ]
  const sizes = parts.map((part) => Buffer.byteLength(part))
  let total = 0
  const samples = sizes.map((size, index) => {
    total += size
    return { atMs: (index + 1) * 10_000, bytes: total }
  })
  return { text: parts.join(""), timing: { samples, endMs: 100_000, beganAtMs: 1_000_000 } }
}

describe("a session split into its visions", () => {
  test("a vision starts where a tool call first writes or runs on its route folder", () => {
    const { text, timing } = visionStream()
    const summary = parseSession(text, timing)
    expect(summary.startedAtMs).toBe(1_000_000)
    expect(
      summary.phases.map(({ vision, startMs, endMs }) => ({ vision, startMs, endMs })),
    ).toEqual([
      { vision: null, startMs: 0, endMs: 40_000 },
      { vision: 1, startMs: 40_000, endMs: 60_000 },
      { vision: 2, startMs: 60_000, endMs: 100_000 },
    ])
  })

  test("the tokens, messages, agents, denials and gaps of each stretch are its own", () => {
    const { text, timing } = visionStream()
    const [before, first, second] = parseSession(text, timing).phases
    expect(before?.stream).toMatchObject({ messages: 3, subagentsSpawned: 0, denials: 0 })
    expect(first?.stream).toMatchObject({ messages: 1, subagentsSpawned: 1, denials: 0 })
    // The denial and the later edit of vision 1 fall in vision 2's stretch: the order they first
    // showed in decides, and vision 9 is no vision of the run.
    expect(second?.stream).toMatchObject({ messages: 3, subagentsSpawned: 0, denials: 1 })
    expect(second?.stream.tokens.output).toBe(60)
    const all = parseSession(text, timing).phases
    expect(all.reduce((sum, phase) => sum + phase.stream.messages, 0)).toBe(7)
  })

  test("a silence is counted in the stretch it ends in", () => {
    const { text, timing } = visionStream()
    const slow = {
      ...timing,
      samples: timing.samples.map((sample, index) =>
        index >= 3 ? { ...sample, atMs: sample.atMs + 200_000 } : sample,
      ),
      endMs: 400_000,
    }
    const [before, first] = parseSession(text, slow).phases
    expect(before?.stream.idleGaps).toBe(0)
    expect(first?.stream).toMatchObject({ idleGaps: 1, idleMs: 210_000 })
  })

  test("a stream with no vision is one stretch before the first, and none without timing", () => {
    const text = assistant("m1", "claude-opus") + result()
    const timing = { samples: [{ atMs: 1000, bytes: Buffer.byteLength(text) }], endMs: 5000 }
    expect(parseSession(text, timing).phases).toMatchObject([
      { vision: null, startMs: 0, endMs: 5000, stream: { messages: 1 } },
    ])
    expect(parseSession(text).phases).toEqual([])
  })

  test("no text of a call reaches the stretches", () => {
    const { text, timing } = visionStream()
    const json = JSON.stringify(parseSession(text, timing).phases)
    expect(json).not.toContain("mkdir")
    expect(json).not.toContain("page.tsx")
  })
})

const T0 = Date.parse("2026-12-20T10:00:00Z")
const iso = (seconds: number) => new Date(T0 + seconds * 1000).toISOString()

const OPUS = "claude-opus-5-5"
const SONNET = "claude-sonnet-5-5"

/** The usage a message begins with; the cache writes are split by lifetime when `writes` is given. */
const began = (
  tokens: { input: number; cacheRead: number; output?: number },
  writes?: { fiveMinutes: number; oneHour: number },
) => ({
  input_tokens: tokens.input,
  cache_read_input_tokens: tokens.cacheRead,
  output_tokens: tokens.output ?? 10,
  cache_creation_input_tokens: (writes?.fiveMinutes ?? 0) + (writes?.oneHour ?? 0),
  ...(writes === undefined
    ? {}
    : {
        cache_creation: {
          ephemeral_5m_input_tokens: writes.fiveMinutes,
          ephemeral_1h_input_tokens: writes.oneHour,
        },
      }),
})

/** A message of the main agent as the stream writes it: its start and its end with the final output. */
const streamed = (
  id: string,
  model: string,
  start: ReturnType<typeof began>,
  output: number,
  thinking = 0,
) =>
  line({
    type: "stream_event",
    parent_tool_use_id: null,
    event: { type: "message_start", message: { id, model, usage: start } },
  }) +
  line({
    type: "stream_event",
    parent_tool_use_id: null,
    api_message_id: id,
    event: {
      type: "message_delta",
      usage: {
        input_tokens: start.input_tokens,
        cache_creation_input_tokens: start.cache_creation_input_tokens,
        cache_read_input_tokens: start.cache_read_input_tokens,
        output_tokens: output,
        output_tokens_details: { thinking_tokens: thinking },
      },
    },
  })

/** An assistant message at `seconds` into the session; a subagent's when `who` is given. */
const said = (
  seconds: number,
  id: string,
  model: string,
  tokens: ReturnType<typeof began>,
  who?: { agent: string; tool: string },
  content: ReadonlyArray<unknown> = [],
) =>
  line({
    type: "assistant",
    timestamp: iso(seconds),
    parent_tool_use_id: who?.tool ?? null,
    ...(who === undefined
      ? {}
      : { agent_id: who.agent, subagent_type: "holyagent:default-writer" }),
    message: { id, model, content, usage: tokens },
  })

/** A tool result at `seconds` into the session, the main agent's or a subagent's. */
const returned = (seconds: number, toolUseId: string, who?: { agent: string; tool: string }) =>
  line({
    type: "user",
    timestamp: iso(seconds),
    parent_tool_use_id: who?.tool ?? null,
    ...(who === undefined ? {} : { agent_id: who.agent }),
    message: { content: [{ type: "tool_result", tool_use_id: toolUseId, content: "ok" }] },
  })

const woke = (seconds: number) =>
  line({ type: "system", subtype: "init", written_at: iso(seconds) })

/** A result as the session writes them: all together when it ends, each with its own stretch. */
const ended = (seconds: number, extra: Record<string, unknown>) =>
  line({ type: "result", subtype: "success", written_at: iso(seconds), ...extra })

const subagent = { agent: "agent-a", tool: "toolu_1" }

/**
 * A session of two parts. The main agent calls the model once in each, a subagent twice in the
 * first; the second part starts 60 seconds after the main agent's last event of the first, and the
 * results come at the end, as a session writes them.
 */
const twoParts = (extra: Record<string, unknown> = {}) => {
  const first = began({ input: 2, cacheRead: 5000 }, { fiveMinutes: 400, oneHour: 600 })
  const second = began({ input: 3, cacheRead: 6000 })
  const worker = began({ input: 4, cacheRead: 800 }, { fiveMinutes: 0, oneHour: 200 })
  return (
    woke(0) +
    streamed("r1", OPUS, first, 300, 100) +
    said(10, "r1", OPUS, first) +
    said(20, "s1", SONNET, worker, subagent) +
    returned(25, "toolu_a", subagent) +
    said(30, "s2", SONNET, worker, subagent) +
    returned(40, "toolu_x") +
    woke(100) +
    streamed("r2", OPUS, second, 500) +
    said(110, "r2", OPUS, second) +
    returned(130, "toolu_y") +
    ended(130, {
      num_turns: 3,
      duration_ms: 40_000,
      permission_denials: [{ tool_name: "Bash" }, { tool_name: "Bash" }],
    }) +
    ended(130, {
      num_turns: 2,
      duration_ms: 30_000,
      total_cost_usd: 0.031196,
      permission_denials: [{ tool_name: "Write" }],
      modelUsage: {
        [OPUS]: {
          inputTokens: 5,
          outputTokens: 1000,
          cacheReadInputTokens: 11_000,
          cacheCreationInputTokens: 1000,
          cacheCreationEphemeral5mInputTokens: 400,
          cacheCreationEphemeral1hInputTokens: 600,
          thinkingTokens: 100,
          costUSD: 0.03,
        },
        [SONNET]: {
          inputTokens: 8,
          outputTokens: 40,
          cacheReadInputTokens: 1600,
          cacheCreationInputTokens: 400,
          cacheCreationEphemeral5mInputTokens: 0,
          cacheCreationEphemeral1hInputTokens: 400,
          thinkingTokens: 15,
          costUSD: 0.001196,
        },
      },
      ...extra,
    })
  )
}

describe("what a resumed session really spent and how long it took", () => {
  test("permission denials are summed over every result, not read from the last", () => {
    const { permissionDenials } = parseSession(twoParts()).metrics
    expect(permissionDenials).toEqual({ total: 3, byTool: { Bash: 2, Write: 1 } })
  })

  test("the wall time, the main agent's active time and the wait are recorded apart", () => {
    const { metrics } = parseSession(twoParts())
    expect(metrics).toMatchObject({ wallMs: 130_000, rootActiveMs: 70_000, waitMs: 60_000 })
    expect(metrics.durationMs).toBeUndefined()
    // A timed stream gives its own end as the wall time.
    const timed = parseSession(twoParts(), { samples: [], endMs: 140_000 }).metrics
    expect(timed).toMatchObject({ wallMs: 140_000, rootActiveMs: 70_000, waitMs: 70_000 })
  })

  test("the calls of the main agent and of its subagents are counted by unique message", () => {
    const { calls, turns } = parseSession(twoParts()).metrics
    expect(calls).toEqual({ root: 2, subagent: 2 })
    expect(turns).toBe(5)
  })

  test("the main agent's wait is measured in each part, from its last event to the next start", () => {
    const { parts } = parseSession(twoParts()).metrics
    expect(
      parts?.map(({ turns, rootActiveMs, waitMs, calls }) => ({
        turns,
        rootActiveMs,
        waitMs,
        calls,
      })),
    ).toEqual([
      { turns: 3, rootActiveMs: 40_000, waitMs: 60_000, calls: 3 },
      { turns: 2, rootActiveMs: 30_000, waitMs: null, calls: 1 },
    ])
  })

  test("each part is priced from the usage of its messages, and the output the stream lacks is added", () => {
    const { parts, pricing, costUsd } = parseSession(twoParts()).metrics
    // List prices per million tokens: Opus 5.5 input 4, 5-minute write 5, 1-hour write 8, read 0.2,
    // output 20; Sonnet 5.5 half of each. A subagent's output is not in the stream, so it is not priced.
    const opusFirst = (2 * 4 + 400 * 5 + 600 * 8 + 5000 * 0.2 + 300 * 20) / 1e6
    const sonnetCall = (4 * 2 + 200 * 4 + 800 * 0.1) / 1e6
    const opusSecond = (3 * 4 + 6000 * 0.2 + 500 * 20) / 1e6
    expect(parts?.[0]?.costUsd).toBeCloseTo(opusFirst + 2 * sonnetCall, 9)
    expect(parts?.[1]?.costUsd).toBeCloseTo(opusSecond, 9)
    expect(pricing?.streamUsd).toBeCloseTo(opusFirst + 2 * sonnetCall + opusSecond, 9)
    // 200 Opus and 40 Sonnet output tokens are in the session's totals and not in its messages.
    expect(pricing?.outputNotInStreamUsd).toBeCloseTo((200 * 20 + 40 * 10) / 1e6, 9)
    expect((pricing?.streamUsd ?? 0) + (pricing?.outputNotInStreamUsd ?? 0)).toBeCloseTo(
      costUsd ?? 0,
      6,
    )
  })

  test("a cache write costs the rate of its lifetime", () => {
    const message = (writes: { fiveMinutes: number; oneHour: number }) =>
      parseSession(said(1, "m", OPUS, began({ input: 0, cacheRead: 0, output: 0 }, writes))).metrics
    const hour = message({ fiveMinutes: 0, oneHour: 1_000_000 })
    const minutes = message({ fiveMinutes: 1_000_000, oneHour: 0 })
    expect(hour.pricing?.streamUsd).toBeCloseTo(8, 9)
    expect(minutes.pricing?.streamUsd).toBeCloseTo(5, 9)
    expect(hour.models[OPUS]).toMatchObject({ cacheCreation5m: 0, cacheCreation1h: 1_000_000 })
  })

  test("the cache writes of a model are recorded by lifetime, and its thinking tokens too", () => {
    const { models } = parseSession(twoParts()).metrics
    expect(models[OPUS]).toMatchObject({
      cacheCreation5m: 400,
      cacheCreation1h: 600,
      thinking: 100,
      outputNotInStream: 200,
    })
    expect(models[SONNET]).toMatchObject({
      cacheCreation5m: 0,
      cacheCreation1h: 400,
      thinking: 15,
      outputNotInStream: 40,
    })
  })

  test("each subagent has its model, calls, tokens and cost, and its output is marked as not in the stream", () => {
    const { agents } = parseSession(twoParts()).metrics
    expect(agents).toHaveLength(1)
    expect(agents?.[0]).toMatchObject({
      agentId: "agent-a",
      type: "holyagent:default-writer",
      model: SONNET,
      calls: 2,
      input: 8,
      cacheCreation5m: 0,
      cacheCreation1h: 400,
      cacheRead: 1600,
      output: null,
    })
    expect(agents?.[0]?.costUsd).toBeCloseTo(2 * ((4 * 2 + 200 * 4 + 800 * 0.1) / 1e6), 9)
  })
})

describe("subagents that are resumed", () => {
  const resumeCall = (id: string) =>
    said(5, "m-resume", OPUS, began({ input: 1, cacheRead: 1 }), undefined, [
      { type: "tool_use", id, name: "SendMessage", input: { to: "a", message: "SECRET" } },
    ])

  test("an agent started again is counted once and its resume apart", () => {
    const text =
      started("a", { tool_use_id: "toolu_a", is_backgrounded: true }) +
      notified("a", "completed") +
      started("a", { tool_use_id: "toolu_a2", is_backgrounded: true }) +
      notified("a", "completed") +
      started("b", { tool_use_id: "toolu_b", is_backgrounded: true }) +
      notified("b", "completed")
    expect(parseSession(text).metrics.subagents).toMatchObject({
      spawned: 2,
      completed: 2,
      resumed: 1,
      resumeFailed: 0,
      byType: { "holyagent:default-writer": 2 },
    })
  })

  test("a resume the session refused is counted, and starts nothing", () => {
    const refused = line({
      type: "user",
      message: {
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_send",
            content: [
              {
                type: "text",
                text: '{"success":false,"message":"Agent \\"a\\" could not be resumed: No transcript found for agent ID: a."}',
              },
            ],
          },
        ],
      },
    })
    const accepted = line({
      type: "user",
      message: {
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_ok",
            content: [{ type: "text", text: '{"success":true,"message":"Resuming agent a"}' }],
          },
        ],
      },
    })
    const text =
      started("a", { is_backgrounded: true }) +
      notified("a", "completed") +
      resumeCall("toolu_send") +
      refused +
      resumeCall("toolu_ok") +
      accepted
    expect(parseSession(text).metrics.subagents).toMatchObject({
      spawned: 1,
      resumed: 0,
      resumeFailed: 1,
    })
  })
})

describe("metrics.json", () => {
  test("it holds numbers, model ids and tool names, and none of the stream's text", async () => {
    const text =
      assistant("m1", "claude-opus") +
      started("a", { is_backgrounded: true }) +
      result({
        modelUsage,
        permission_denials: [{ tool_name: "Write", tool_input: { file_path: "/SECRET/path" } }],
      })
    const encoded = await Effect.runPromise(
      encodeMetrics("holyagent-web-r1", parseSession(text).metrics),
    )
    expect(encoded).not.toContain("SECRET")
    const decoded = await Effect.runPromise(decodeMetrics("metrics.json", encoded))
    expect(decoded.runId).toBe("holyagent-web-r1")
    expect(decoded.models["claude-haiku"]?.costUsd).toBe(2)
  })

  test("an unknown field is refused when it is read back", async () => {
    const encoded = await Effect.runPromise(encodeMetrics("r", parseSession(result()).metrics))
    const withExtra = JSON.stringify({ ...JSON.parse(encoded), prompt: "text" })
    expect((await Effect.runPromise(Effect.flip(decodeMetrics("m", withExtra))))._tag).toBe(
      "RecordInvalid",
    )
  })
})

describe("what the subagents' own transcripts add to the stream", () => {
  /** One line of `subagents/agent-<id>.jsonl`: a message with the usage it ended with. */
  const written = (seconds: number, id: string, tokens: ReturnType<typeof began>, model = SONNET) =>
    line({
      type: "assistant",
      timestamp: iso(seconds),
      agentId: "agent-a",
      message: { id, model, content: [{ type: "text", text: "SECRET TRANSCRIPT" }], usage: tokens },
    })
  const worker = began({ input: 4, cacheRead: 800 }, { fiveMinutes: 0, oneHour: 200 })
  const transcript = (...lines: Array<string>) => ({
    agentId: "agent-a",
    type: "holyagent:default-writer" as string | undefined,
    text: lines.join(""),
  })

  test("the final output of each call of an agent replaces the start the stream held", () => {
    const { metrics } = parseSession(
      twoParts(),
      undefined,
      // A message's blocks are lines of their own, each with the usage it ended with.
      [
        transcript(
          written(20, "s1", { ...worker, output_tokens: 3 }),
          written(20, "s1", { ...worker, output_tokens: 700 }),
          written(30, "s2", { ...worker, output_tokens: 300 }),
        ),
      ],
    )
    expect(metrics.agents?.[0]).toMatchObject({
      agentId: "agent-a",
      calls: 2,
      output: 1000,
      transcript: true,
    })
    // 2 calls of 4 input, 200 one-hour cache writes and 800 cache reads, and 1000 output in all.
    expect(metrics.agents?.[0]?.costUsd).toBeCloseTo(
      (2 * (4 * 2 + 200 * 4 + 800 * 0.1) + 1000 * 10) / 1e6,
      9,
    )
    // The output the session's totals have and the messages lack shrinks by what the copies hold.
    expect(metrics.models[SONNET]?.outputNotInStream).toBe(0)
    expect(metrics.transcripts).toEqual({ used: 1, missing: 0 })
  })

  test("without a transcript an agent's output stays unmeasured and is counted as missing", () => {
    const { metrics } = parseSession(twoParts(), undefined, [])
    expect(metrics.agents?.[0]).toMatchObject({ output: null })
    expect(metrics.agents?.[0]?.transcript).toBeUndefined()
    expect(metrics.transcripts).toEqual({ used: 0, missing: 0 })
    const spawned =
      started("agent-a", { tool_use_id: "toolu_a", is_backgrounded: true }) +
      notified("agent-a", "completed")
    expect(parseSession(twoParts() + spawned, undefined, []).metrics.transcripts).toEqual({
      used: 0,
      missing: 1,
    })
    // A record made without looking for transcripts says nothing about them.
    expect(parseSession(twoParts()).metrics.transcripts).toBeUndefined()
  })

  test("a call the stream never showed is added in the part it was made in", () => {
    const { metrics } = parseSession(twoParts(), undefined, [
      transcript(
        written(20, "s1", worker),
        written(30, "s2", worker),
        written(105, "s3", { ...worker, output_tokens: 50 }),
      ),
    ])
    expect(metrics.calls).toEqual({ root: 2, subagent: 3 })
    expect(metrics.parts?.map((part) => part.calls)).toEqual([3, 2])
  })

  test("usage is summed by role: the main agent and each subagent type", () => {
    const { roles } = parseSession(twoParts(), undefined, [
      transcript(
        written(20, "s1", { ...worker, output_tokens: 700 }),
        written(30, "s2", { ...worker, output_tokens: 300 }),
      ),
    ]).metrics
    expect(Object.keys(roles ?? {}).toSorted()).toEqual(["holyagent:default-writer", "root"])
    expect(roles?.["holyagent:default-writer"]).toMatchObject({
      agents: 1,
      calls: 2,
      input: 8,
      cacheCreation5m: 0,
      cacheCreation1h: 400,
      cacheRead: 1600,
      output: 1000,
    })
    expect(roles?.["root"]).toMatchObject({ agents: 1, calls: 2, output: 800 })
    const opusFirst = (2 * 4 + 400 * 5 + 600 * 8 + 5000 * 0.2 + 300 * 20) / 1e6
    const opusSecond = (3 * 4 + 6000 * 0.2 + 500 * 20) / 1e6
    expect(roles?.["root"]?.costUsd).toBeCloseTo(opusFirst + opusSecond, 9)
  })

  test("the type of an agent comes from its meta.json when the stream names none", () => {
    const { roles } = parseSession(
      said(20, "s1", SONNET, worker, { agent: "agent-a", tool: "toolu_1" }).replace(
        ',"subagent_type":"holyagent:default-writer"',
        "",
      ),
      undefined,
      [{ agentId: "agent-a", type: "holyagent:heavy-writer", text: written(20, "s1", worker) }],
    ).metrics
    expect(Object.keys(roles ?? {})).toContain("holyagent:heavy-writer")
  })

  test("no text of a transcript reaches metrics.json", async () => {
    const { metrics } = parseSession(twoParts(), undefined, [transcript(written(20, "s1", worker))])
    const encoded = await Effect.runPromise(encodeMetrics("holyagent-web-r1", metrics))
    expect(encoded).not.toContain("SECRET")
    const decoded = await Effect.runPromise(decodeMetrics("metrics.json", encoded))
    expect(decoded.agents?.[0]?.transcript).toBe(true)
  })
})
