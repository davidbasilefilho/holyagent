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
      "claude-opus": { input: 100, output: 200, cacheCreation: 300, cacheRead: 4000, costUsd: 8 },
      "claude-haiku": { input: 1, output: 2, cacheCreation: 4, cacheRead: 30, costUsd: 2 },
    })
    // The result's own `usage` is the main thread's; the manifest records the whole session's.
    expect(summary.tokens).toEqual({ input: 101, output: 202, cacheCreation: 304, cacheRead: 4030 })
    expect(summary.metrics.tokens).toEqual(summary.tokens)
    expect(summary.metrics).toMatchObject({
      costUsd: 10,
      turns: 12,
      durationMs: 90_000,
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

  test("turns and wall time sum over every result, while the cost and API time stay cumulative", () => {
    const metrics = parseSession(
      result({ num_turns: 80, duration_ms: 600, duration_api_ms: 500, total_cost_usd: 5 }) +
        result({ num_turns: 3, duration_ms: 20, duration_api_ms: 500, total_cost_usd: 5 }) +
        result({ num_turns: 2, duration_ms: 10, duration_api_ms: 520, total_cost_usd: 5.5 }),
    ).metrics
    expect(metrics).toMatchObject({
      turns: 85,
      durationMs: 630,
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
    })
  })

  test("a shell task, a monitor and an ambient task are not agents, and a run again of one task counts again", () => {
    const text =
      started("sh", { task_type: "local_bash", subagent_type: undefined }) +
      started("amb", { ambient: true }) +
      started("again", { run_id: "r1" }) +
      notified("again", "completed") +
      started("again", { run_id: "r2" }) +
      notified("again", "failed")
    expect(parseSession(text).metrics.subagents).toMatchObject({
      spawned: 2,
      completed: 1,
      failed: 1,
      unfinished: 0,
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
