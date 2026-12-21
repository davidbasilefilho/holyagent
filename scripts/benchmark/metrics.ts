import { Effect, Option, Schema } from "effect"

import { requestCost } from "../../packages/core/src/pricing/prices.ts"
import { RecordInvalid } from "./errors.ts"
import { Calls, ModelSpend, type StreamSlice, Tokens, VISION_COUNT } from "./schema.ts"

export { ModelSpend }

/**
 * A silence in the session's stream at least this long counts as an idle gap: the session waits for
 * a model, a tool or an agent and nothing arrives. Background agents keep the stream busy while the
 * main agent waits, so the gaps understate its waiting; `waitMs` and the parts' waits measure
 * that.
 */
export const IDLE_GAP_MS = 60_000

const Amount = Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0))
const Name = Schema.String.check(Schema.isNonEmpty())

/**
 * One subagent as the stream shows it, by the id of the agent: every resume of it counts in its
 * calls. The stream holds only the usage a subagent's messages began with, so its output is null
 * and its cost leaves the output out.
 */
export const AgentSpend = Schema.Struct({
  agentId: Name,
  /** The subagent type it was launched as; null when the stream names none. */
  type: Schema.NullOr(Schema.String),
  model: Name,
  /** Unique model calls (message ids). */
  calls: Amount,
  input: Amount,
  cacheCreation5m: Amount,
  cacheCreation1h: Amount,
  cacheRead: Amount,
  /** Null when the stream does not hold it. */
  output: Schema.NullOr(Amount),
  /** Priced from the tokens the stream holds; null when the model has no price. */
  costUsd: Schema.NullOr(Amount),
  /**
   * True when the numbers are the agent's own transcript (copied into the run's `subagents/` folder
   * while the session ran), which holds each call's final usage, output included; absent when they
   * come from the stream alone.
   */
  transcript: Schema.optionalKey(Schema.Boolean),
})
/** One subagent as the stream shows it. */
export type AgentSpend = typeof AgentSpend.Type

/**
 * What one role spent: the main agent (`root`) or all the subagents of one type
 * (`holyagent:heavy-writer`, or `subagent` when the stream names no type), summed over its agents.
 * The cost is the list price of the calls' tokens, each cache write at the rate of its lifetime;
 * null when a model has no price.
 */
export const RoleSpend = Schema.Struct({
  /** Agents of the role: 1 for `root`. */
  agents: Amount,
  /** Unique model calls (message ids). */
  calls: Amount,
  input: Amount,
  cacheCreation5m: Amount,
  cacheCreation1h: Amount,
  cacheRead: Amount,
  /** Null when a call of the role has no final output in the stream or its transcript. */
  output: Schema.NullOr(Amount),
  costUsd: Schema.NullOr(Amount),
})
/** What one role spent. */
export type RoleSpend = typeof RoleSpend.Type

/** The key of the main agent in {@link SessionMetrics.roles}. */
export const ROOT_ROLE = "root"

/** The key of a subagent whose type the stream does not name. */
export const UNTYPED_ROLE = "subagent"

/**
 * One part of the session: the stretch from one start of the main agent to its result. A session
 * that is resumed has one part for each result.
 */
export const PartMetrics = Schema.Struct({
  turns: Amount,
  /** The part's own duration as its result reports it; null when it wrote no result. */
  rootActiveMs: Schema.NullOr(Amount),
  /**
   * The time the main agent waited after its last event of the part until the next part started;
   * null for the last part, which waits for nothing, and when the stream gives no times.
   */
  waitMs: Schema.NullOr(Amount),
  /** Unique model calls (message ids) first seen in the part, the main agent's and the subagents'. */
  calls: Amount,
  /** The part's calls priced from the tokens the stream holds; null when a model has no price. */
  costUsd: Schema.NullOr(Amount),
})
/** One part of the session. */
export type PartMetrics = typeof PartMetrics.Type

/**
 * The measurements of one session, read from its stream into numbers, model ids and enums. It holds
 * no text of the stream: no prompt, answer, command, path or tool input. A field marked "absent in
 * older records" was not measured when the record was written.
 */
export const SessionMetrics = Schema.Struct({
  /** Spend by model id; the main model and every subagent's model are in it. */
  models: Schema.Record(Schema.String, ModelSpend),
  /** The tokens of every model together, which the manifest records. */
  tokens: Tokens,
  /** The cost of the whole session as the session reported it; null when it reported none. */
  costUsd: Schema.NullOr(Amount),
  /** The turns of the main agent, summed over every result: the harness's own count. */
  turns: Amount,
  /** Results the session wrote after its first: each is a wake of the main agent. */
  wakes: Amount,
  /**
   * The session's wall time, from its start to its end; absent in older records. A stream that was
   * not timed gives the span of its own timestamps.
   */
  wallMs: Schema.optionalKey(Schema.NullOr(Amount)),
  /**
   * The time the main agent was active: the sum of every result's own duration, which counts only
   * its own stretch; absent in older records.
   */
  rootActiveMs: Schema.optionalKey(Schema.NullOr(Amount)),
  /**
   * The wall time minus the active time: the main agent waiting for its agents; absent in older
   * records.
   */
  waitMs: Schema.optionalKey(Schema.NullOr(Amount)),
  /**
   * Older records name the summed result duration this way; it is the `rootActiveMs` of such a
   * record.
   */
  durationMs: Schema.optionalKey(Schema.NullOr(Amount)),
  /** The time the session spent in API calls, when it reported it. */
  apiMs: Schema.NullOr(Amount),
  /**
   * The model calls (unique message ids) of the main agent and of its subagents; absent in older
   * records.
   */
  calls: Schema.optionalKey(Calls),
  subagents: Schema.Struct({
    /** Unique agents, resumes not counted again. */
    spawned: Amount,
    completed: Amount,
    failed: Amount,
    stopped: Amount,
    /** Spawned and never reported finished: work the session may have lost. */
    unfinished: Amount,
    /** How many of each subagent type were spawned. */
    byType: Schema.Record(Schema.String, Amount),
    /** Resumes of an agent that had started, each a start event again; absent in older records. */
    resumed: Schema.optionalKey(Amount),
    /** Resumes the session refused (a transcript that was gone), which started nothing. */
    resumeFailed: Schema.optionalKey(Amount),
  }),
  /**
   * Each subagent's model, calls, tokens and cost where the stream holds them; absent in older
   * records.
   */
  agents: Schema.optionalKey(Schema.Array(AgentSpend)),
  /**
   * Spend by role, the main agent as `root` and each subagent type by name, from the stream and the
   * subagents' transcripts; absent in older records.
   */
  roles: Schema.optionalKey(Schema.Record(Schema.String, RoleSpend)),
  /**
   * How many subagents' transcripts the session's copies held (`used`) and how many spawned agents
   * had none (`missing`, whose output the stream cannot give); absent in a record made without
   * looking for transcripts.
   */
  transcripts: Schema.optionalKey(Schema.Struct({ used: Amount, missing: Amount })),
  /** The session by part (one result each), with each part's wait and cost; absent in older records. */
  parts: Schema.optionalKey(Schema.Array(PartMetrics)),
  /**
   * The session priced at list price from the tokens of each message, each cache write at the rate
   * of its lifetime. `streamUsd` is what the stream's usage covers and `outputNotInStreamUsd` the
   * output it does not show; the two add up to `costUsd`. Null where a model has no price.
   */
  pricing: Schema.optionalKey(
    Schema.Struct({
      streamUsd: Schema.NullOr(Amount),
      outputNotInStreamUsd: Schema.NullOr(Amount),
    }),
  ),
  permissionDenials: Schema.Struct({
    total: Amount,
    byTool: Schema.Record(Schema.String, Amount),
  }),
  /**
   * Silences of the stream; absent when the runner could not time the stream. Not the main agent's
   * waiting: see `waitMs`.
   */
  idle: Schema.optionalKey(
    Schema.Struct({
      thresholdMs: Amount,
      gaps: Amount,
      totalMs: Amount,
      longestMs: Amount,
    }),
  ),
})
/** The measurements of one session. */
export type SessionMetrics = typeof SessionMetrics.Type

/** The `metrics.json` of one run: its session's measurements and the run they belong to. */
export const Metrics = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  runId: Name,
  ...SessionMetrics.fields,
})
/** The `metrics.json` of one run. */
export type Metrics = typeof Metrics.Type

/**
 * When the stream's bytes arrived: the stream file's size sampled while the session ran, and when
 * the session ended, all in milliseconds from its start.
 */
export interface StreamTiming {
  readonly samples: ReadonlyArray<{ readonly atMs: number; readonly bytes: number }>
  readonly endMs: number
  /** The wall clock (epoch milliseconds) at the session's start, which places the stream in time. */
  readonly beganAtMs?: number
}

/**
 * One stretch of the session, from the first sign of one vision to the first sign of the next: the
 * stretch before any vision (`vision` null) and then one for each vision in the order it first
 * showed in the stream. Its times are milliseconds from the session's start, known to within the
 * sampling of the stream (a few seconds).
 */
export interface Phase {
  /** The vision (1 to {@link VISION_COUNT}) the stretch begins with; null before the first. */
  readonly vision: number | null
  readonly startMs: number
  readonly endMs: number
  readonly stream: StreamSlice
}

const Usage = Schema.Struct({
  input_tokens: Schema.optionalKey(Schema.Number),
  output_tokens: Schema.optionalKey(Schema.Number),
  cache_creation_input_tokens: Schema.optionalKey(Schema.Number),
  cache_read_input_tokens: Schema.optionalKey(Schema.Number),
  cache_creation: Schema.optionalKey(
    Schema.Struct({
      ephemeral_5m_input_tokens: Schema.optionalKey(Schema.Number),
      ephemeral_1h_input_tokens: Schema.optionalKey(Schema.Number),
    }),
  ),
})

const ModelUsage = Schema.Struct({
  inputTokens: Schema.optionalKey(Schema.Number),
  outputTokens: Schema.optionalKey(Schema.Number),
  cacheReadInputTokens: Schema.optionalKey(Schema.Number),
  cacheCreationInputTokens: Schema.optionalKey(Schema.Number),
  cacheCreationEphemeral5mInputTokens: Schema.optionalKey(Schema.Number),
  cacheCreationEphemeral1hInputTokens: Schema.optionalKey(Schema.Number),
  thinkingTokens: Schema.optionalKey(Schema.Number),
  costUSD: Schema.optionalKey(Schema.Number),
})

const ResultEvent = Schema.Struct({
  type: Schema.Literal("result"),
  num_turns: Schema.optionalKey(Schema.Number),
  total_cost_usd: Schema.optionalKey(Schema.Number),
  duration_ms: Schema.optionalKey(Schema.Number),
  duration_api_ms: Schema.optionalKey(Schema.Number),
  usage: Schema.optionalKey(Usage),
  modelUsage: Schema.optionalKey(Schema.Record(Schema.String, ModelUsage)),
  permission_denials: Schema.optionalKey(
    Schema.Array(Schema.Struct({ tool_name: Schema.optionalKey(Schema.String) })),
  ),
})

/** Who wrote an event: the main agent has neither an agent id nor a parent tool call. */
const Author = {
  parent_tool_use_id: Schema.optionalKey(Schema.NullOr(Schema.String)),
  agent_id: Schema.optionalKey(Schema.String),
}

const AssistantEvent = Schema.Struct({
  type: Schema.Literal("assistant"),
  ...Author,
  subagent_type: Schema.optionalKey(Schema.String),
  message: Schema.Struct({
    id: Schema.optionalKey(Schema.String),
    model: Schema.optionalKey(Schema.String),
    usage: Schema.optionalKey(Usage),
    content: Schema.optionalKey(Schema.Unknown),
  }),
})

/**
 * The main agent's streamed messages: `message_start` carries the usage a message began with (the
 * cache writes split by lifetime) and `message_delta` its final output. A subagent's messages are
 * not streamed.
 */
const StreamEvent = Schema.Struct({
  type: Schema.Literal("stream_event"),
  api_message_id: Schema.optionalKey(Schema.String),
  event: Schema.Struct({
    type: Schema.String,
    message: Schema.optionalKey(
      Schema.Struct({
        id: Schema.String,
        model: Schema.optionalKey(Schema.String),
        usage: Schema.optionalKey(Usage),
      }),
    ),
    usage: Schema.optionalKey(Usage),
  }),
})

const ToolUseBlock = Schema.Struct({
  type: Schema.Literal("tool_use"),
  id: Schema.optionalKey(Schema.String),
  name: Schema.String,
  input: Schema.Record(Schema.String, Schema.Unknown),
})

/**
 * One line of a subagent's transcript (`subagents/agent-<id>.jsonl`): an assistant message with its
 * final usage. The id of the agent is on the line as `agentId`.
 */
const TranscriptLine = Schema.Struct({
  type: Schema.Literal("assistant"),
  timestamp: Schema.optionalKey(Schema.String),
  message: Schema.Struct({
    id: Schema.String,
    model: Schema.String,
    usage: Usage,
  }),
})

/** A subagent's own record of its session, as copied into the run folder. */
export interface AgentTranscript {
  readonly agentId: string
  /** The subagent type from its `meta.json`; undefined when the copy has none. */
  readonly type: string | undefined
  /** The text of the `agent-<id>.jsonl` file. */
  readonly text: string
}

/** The tools whose calls make a vision's files or folder: a read of one is no sign of it. */
const MAKING_TOOLS: ReadonlySet<string> = new Set(["Write", "Edit", "MultiEdit", "Bash"])

/** The inputs of a tool call that name a place: where a vision's files or folder show up. */
const PLACE_INPUTS = ["file_path", "path", "notebook_path", "command"] as const

/** A vision's route folder in a path or command: `vision/3`, `vision/3/page.tsx`. */
const VISION_PLACE = /(?:^|[\\/\s"'])vision[\\/]([1-9]\d*)(?!\d)/g

const TaskStarted = Schema.Struct({
  type: Schema.Literal("system"),
  subtype: Schema.Literal("task_started"),
  task_id: Schema.String,
  tool_use_id: Schema.optionalKey(Schema.String),
  subagent_type: Schema.optionalKey(Schema.String),
  task_type: Schema.optionalKey(Schema.String),
  is_backgrounded: Schema.optionalKey(Schema.Boolean),
  ambient: Schema.optionalKey(Schema.Boolean),
})

const TaskNotification = Schema.Struct({
  type: Schema.Literal("system"),
  subtype: Schema.Literal("task_notification"),
  task_id: Schema.String,
  status: Schema.Literals(["completed", "failed", "stopped"]),
})

const PermissionDenied = Schema.Struct({
  type: Schema.Literal("system"),
  subtype: Schema.Literal("permission_denied"),
  tool_name: Schema.optionalKey(Schema.String),
})

/** The start of a part: the session starts, or wakes for a new message. */
const Init = Schema.Struct({
  type: Schema.Literal("system"),
  subtype: Schema.Literal("init"),
})

const ToolResultEvent = Schema.Struct({
  type: Schema.Literal("user"),
  ...Author,
  message: Schema.Struct({ content: Schema.Unknown }),
})

const ToolResultBlock = Schema.Struct({
  type: Schema.Literal("tool_result"),
  tool_use_id: Schema.String,
  is_error: Schema.optionalKey(Schema.Boolean),
  content: Schema.optionalKey(Schema.Unknown),
})

/** When an event was written: the messages carry `timestamp`, the system events `written_at`. */
const Stamp = Schema.Struct({
  timestamp: Schema.optionalKey(Schema.String),
  written_at: Schema.optionalKey(Schema.String),
})

// A transcript is written by the host and extended between versions, so a field it adds is ignored.
const transcriptLine = Schema.decodeUnknownOption(Schema.fromJsonString(TranscriptLine), {
  onExcessProperty: "ignore",
})
const resultEvent = Schema.decodeUnknownOption(ResultEvent)
const assistantEvent = Schema.decodeUnknownOption(AssistantEvent)
const streamEvent = Schema.decodeUnknownOption(StreamEvent)
const taskStarted = Schema.decodeUnknownOption(TaskStarted)
const taskNotification = Schema.decodeUnknownOption(TaskNotification)
const permissionDenied = Schema.decodeUnknownOption(PermissionDenied)
const initEvent = Schema.decodeUnknownOption(Init)
const toolResultEvent = Schema.decodeUnknownOption(ToolResultEvent)
const toolResultBlock = Schema.decodeUnknownOption(ToolResultBlock)
const toolUseBlock = Schema.decodeUnknownOption(ToolUseBlock)
const stamp = Schema.decodeUnknownOption(Stamp)

/** The tool call that sends a message to an agent, and so resumes one that has finished. */
const RESUME_TOOL = "SendMessage"

/** What the session says when a resume finds no transcript of the agent. */
const RESUME_REFUSED = /could not be resumed/i

/**
 * The visions a tool call's inputs name by path or command (the number only: no text of the call is
 * kept), each at most once.
 */
const visionsNamed = (content: unknown): ReadonlyArray<number> => {
  if (!Array.isArray(content)) return []
  const found = new Set<number>()
  for (const item of content) {
    const block = toolUseBlock(item)
    if (Option.isNone(block) || !MAKING_TOOLS.has(block.value.name)) continue
    for (const key of PLACE_INPUTS) {
      const value = block.value.input[key]
      if (typeof value !== "string") continue
      for (const match of value.matchAll(VISION_PLACE)) {
        const vision = Number(match[1])
        if (vision <= VISION_COUNT) found.add(vision)
      }
    }
  }
  return [...found]
}

/** The ids of the calls of the resume tool in an assistant message's content. */
const resumeCalls = (content: unknown): ReadonlyArray<string> => {
  if (!Array.isArray(content)) return []
  return content.flatMap((item) => {
    const block = toolUseBlock(item)
    return Option.isSome(block) && block.value.name === RESUME_TOOL && block.value.id !== undefined
      ? [block.value.id]
      : []
  })
}

/** Whether a tool result says the session refused a resume: the text of the result, not kept. */
const refusedResume = (content: unknown) => {
  const texts = typeof content === "string" ? [content] : Array.isArray(content) ? content : []
  return texts.some((item) => {
    const text = typeof item === "string" ? item : (item as { text?: unknown } | null)?.text
    return typeof text === "string" && RESUME_REFUSED.test(text)
  })
}

const amount = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value) || value < 0 ? 0 : value

const time = (value: string | undefined) => {
  const parsed = value === undefined ? Number.NaN : Date.parse(value)
  return Number.isNaN(parsed) ? undefined : parsed
}

type TaskState = "running" | "completed" | "failed" | "stopped"

interface Task {
  readonly taskId: string
  toolUseId: string | undefined
  background: boolean | undefined
  state: TaskState
}

/** One model call (a message id) as the stream shows it, the largest of the usage it carried. */
interface Message {
  readonly model: string
  /** The id of the subagent that made the call; undefined for the main agent. */
  readonly agent: string | undefined
  readonly type: string | undefined
  /** The event the call first showed in. */
  readonly event: number
  /** The part of the session it first showed in. */
  readonly part: number
  input: number
  output: number
  cacheCreation: number
  /** The part of `cacheCreation` written with the 1-hour lifetime; the rest has the 5-minute one. */
  cacheCreation1h: number
  cacheRead: number
  /** Whether `output` is the call's final count: only a streamed message ends with one. */
  final: boolean
}

/** One part of the session while it is read. */
interface Part {
  /** When the part started (its init event), in epoch milliseconds. */
  init: number | undefined
  /** The last event of the main agent in the part: its time and its event number. */
  lastRoot: number | undefined
  lastRootEvent: number | undefined
  turns: number
  rootActiveMs: number | null
  seen: boolean
}

const freshPart = (): Part => ({
  init: undefined,
  lastRoot: undefined,
  lastRootEvent: undefined,
  turns: 0,
  rootActiveMs: null,
  seen: false,
})

/** Reads the events of one session's stream, in order, into its {@link SessionMetrics}. */
export interface MetricsReader {
  /** Takes the next event of the stream and the byte offset at which its line ends. */
  readonly add: (event: unknown, endByte: number) => void
  /**
   * Takes one subagent's transcript, whose messages carry the final usage the stream holds only the
   * start of. Call it for every transcript before {@link MetricsReader.finish}; a message the stream
   * showed is completed, one it did not is added.
   */
  readonly transcript: (transcript: AgentTranscript) => void
  /** The measurements of what was added, timed when `timing` is given. */
  readonly finish: (timing?: StreamTiming) => SessionMetrics
  /**
   * The session split into its {@link Phase}s by when each vision first showed in the stream (a file
   * written or a command run on its route folder), each with what the stream spent in it.
   */
  readonly phases: (timing: StreamTiming) => ReadonlyArray<Phase>
}

const bump = (counts: Record<string, number>, key: string) => {
  counts[key] = (counts[key] ?? 0) + 1
}

const add = (to: ModelSpend, from: ModelSpend): ModelSpend => ({
  input: to.input + from.input,
  output: to.output + from.output,
  cacheCreation: to.cacheCreation + from.cacheCreation,
  cacheRead: to.cacheRead + from.cacheRead,
  cacheCreation5m: (to.cacheCreation5m ?? 0) + (from.cacheCreation5m ?? 0),
  cacheCreation1h: (to.cacheCreation1h ?? 0) + (from.cacheCreation1h ?? 0),
  costUsd: to.costUsd === null || from.costUsd === null ? null : to.costUsd + from.costUsd,
})

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

/** The sum of costs, null when any is unknown. */
const sumCosts = (costs: ReadonlyArray<number | null>) =>
  costs.some((cost) => cost === null) ? null : sum(costs.map((cost) => cost ?? 0))

/**
 * One call priced at list price from its own tokens, its cache writes at the rate of their
 * lifetime; null when the model has no price. A call whose output is not final prices without it.
 */
const priced = (
  model: string,
  tokens: {
    readonly input: number
    readonly output: number
    readonly cacheCreation: number
    readonly cacheCreation1h: number
    readonly cacheRead: number
  },
) => {
  const cost = requestCost(model, {
    input: tokens.input,
    output: tokens.output,
    cacheRead: tokens.cacheRead,
    cacheWrite: tokens.cacheCreation,
    cacheWrite1h: tokens.cacheCreation1h,
  })
  return cost.status === "priced" ? cost.usd : null
}

const messageCost = (message: Message) =>
  priced(message.model, { ...message, output: message.final ? message.output : 0 })

/**
 * Starts reading a session's stream. The tokens and the cost come from the last result event's
 * per-model table, which covers every model the session used, subagents included (both are
 * cumulative); the turns, the active time and the permission denials are the sums over every
 * result, since each resumption's result counts only its own stretch; a session that wrote no
 * result (one stopped by its time limit) is summed from its assistant messages instead, each
 * message once, with no cost. Each message is also priced from its own usage, which gives the cost
 * of every part and of every subagent. A subagent is spawned by a `task_started` event of kind
 * `local_agent` (the same agent starting again is a resume, not a new agent), and it finishes by a
 * `task_notification` (a background agent) or by the result of the tool call that started it (a
 * foreground one).
 */
export const createMetricsReader = (
  options: { readonly transcripts?: boolean } = {},
): MetricsReader => {
  // The agents whose transcript was taken, for the record of how many spawned agents have none.
  const withTranscript = new Set<string>()
  // When each event of the stream was written, to place a message the stream did not show.
  const eventTimes: Array<number | undefined> = []
  let result: typeof ResultEvent.Type | undefined
  let results = 0
  let rootActiveMs: number | null = null
  // A part starts at each init event; the results (written together when a session ends) fill the
  // parts in order, so a stream without init events is one part for every result.
  let inits = 0
  const parts: Array<Part> = [freshPart()]
  const messages = new Map<string, Message>()
  let startedMessage: string | undefined
  const tasks = new Map<string, Task>()
  const agentTypes = new Map<string, string>()
  const resumeCallIds = new Set<string>()
  let resumes = 0
  let refusedResumes = 0
  // The first and the last time the stream shows, for the wall time of a stream that was not timed.
  let firstAt: number | undefined
  let lastAt: number | undefined
  // For the phases: the event each vision first showed in, and the events of each kind.
  const firstSeen = new Map<number, number>()
  const spawnEvents: Array<number> = []
  const denialEventIndexes: Array<number> = []
  const types: Record<string, number> = {}
  const denials: Record<string, number> = {}
  const resultDenials: Array<string> = []
  let denialLists = 0
  let denialEvents = 0
  const ends: Array<number> = []
  const partAt = (position: number) => {
    while (parts.length <= position) parts.push(freshPart())
    return parts[position] ?? freshPart()
  }
  const open = () => partAt(Math.max(0, inits - 1))
  // The part a time falls in (the last that had started by then) and the last event written by it.
  const partAtTime = (at: number) =>
    parts.reduce(
      (found, part, position) => (part.init !== undefined && part.init <= at ? position : found),
      0,
    )
  let timeline: Array<{ readonly at: number; readonly index: number }> | undefined
  const eventAtTime = (at: number) => {
    timeline ??= eventTimes
      .flatMap((value, index) => (value === undefined ? [] : [{ at: value, index }]))
      .toSorted((a, b) => a.at - b.at || a.index - b.index)
    let low = 0
    let high = timeline.length - 1
    let found = 0
    while (low <= high) {
      const middle = (low + high) >> 1
      const entry = timeline[middle]
      if (entry !== undefined && entry.at <= at) {
        found = entry.index
        low = middle + 1
      } else high = middle - 1
    }
    return found
  }

  const track = (
    id: string,
    model: string | undefined,
    usage: typeof Usage.Type | undefined,
    author: { readonly agent: string | undefined; readonly type: string | undefined },
    index: number,
    final: boolean,
    part: number = Math.max(0, inits - 1),
  ) => {
    const known = messages.get(id)
    if (known === undefined && model === undefined) return
    const message: Message = known ?? {
      model: model ?? "",
      agent: author.agent,
      type: author.type,
      event: index,
      part,
      input: 0,
      output: 0,
      cacheCreation: 0,
      cacheCreation1h: 0,
      cacheRead: 0,
      final: false,
    }
    if (known === undefined) {
      messages.set(id, message)
      partAt(part).seen = true
    }
    // A message's later events carry the usage it began with again, and its end the final output.
    if (usage !== undefined) {
      message.input = Math.max(message.input, amount(usage.input_tokens))
      message.output = Math.max(message.output, amount(usage.output_tokens))
      message.cacheCreation = Math.max(
        message.cacheCreation,
        amount(usage.cache_creation_input_tokens),
      )
      message.cacheRead = Math.max(message.cacheRead, amount(usage.cache_read_input_tokens))
      if (usage.cache_creation !== undefined)
        message.cacheCreation1h = Math.max(
          message.cacheCreation1h,
          amount(usage.cache_creation.ephemeral_1h_input_tokens),
        )
    }
    if (final) message.final = true
  }

  return {
    add: (event, endByte) => {
      const index = ends.length
      ends.push(endByte)
      const at = Option.flatMap(stamp(event), (value) =>
        Option.fromNullishOr(time(value.timestamp ?? value.written_at)),
      )
      eventTimes.push(Option.getOrUndefined(at))
      if (Option.isSome(at)) {
        firstAt = Math.min(firstAt ?? at.value, at.value)
        lastAt = Math.max(lastAt ?? at.value, at.value)
      }
      const final = resultEvent(event)
      if (Option.isSome(final)) {
        result = final.value
        const part = partAt(results)
        results += 1
        part.seen = true
        part.turns = final.value.num_turns ?? 0
        if (final.value.duration_ms !== undefined) {
          part.rootActiveMs = final.value.duration_ms
          rootActiveMs = (rootActiveMs ?? 0) + final.value.duration_ms
        }
        if (final.value.permission_denials !== undefined) {
          denialLists += 1
          for (const denial of final.value.permission_denials)
            resultDenials.push(denial.tool_name ?? "unknown")
        }
        return
      }
      const streamed = streamEvent(event)
      if (Option.isSome(streamed)) {
        const { event: inner, api_message_id: apiId } = streamed.value
        if (inner.type === "message_start" && inner.message !== undefined) {
          startedMessage = inner.message.id
          track(
            inner.message.id,
            inner.message.model,
            inner.message.usage,
            { agent: undefined, type: undefined },
            index,
            false,
          )
        } else if (inner.type === "message_delta")
          track(
            apiId ?? startedMessage ?? "",
            undefined,
            inner.usage,
            { agent: undefined, type: undefined },
            index,
            true,
          )
        return
      }
      const assistant = assistantEvent(event)
      if (Option.isSome(assistant)) {
        const { id, model, usage, content } = assistant.value.message
        const agent = assistant.value.agent_id ?? assistant.value.parent_tool_use_id ?? undefined
        if (agent === undefined && Option.isSome(at)) {
          const part = open()
          part.seen = true
          part.lastRoot = Math.max(part.lastRoot ?? at.value, at.value)
          part.lastRootEvent = index
        }
        for (const vision of visionsNamed(content)) firstSeen.getOrInsert(vision, index)
        for (const call of resumeCalls(content)) resumeCallIds.add(call)
        if (id !== undefined && model !== undefined && usage !== undefined)
          track(id, model, usage, { agent, type: assistant.value.subagent_type }, index, false)
        return
      }
      const started = taskStarted(event)
      if (Option.isSome(started)) {
        const task = started.value
        const isAgent =
          task.ambient !== true &&
          (task.task_type === "local_agent" ||
            (task.task_type === undefined && task.subagent_type !== undefined))
        if (isAgent) {
          const known = tasks.get(task.task_id)
          if (known === undefined) {
            tasks.set(task.task_id, {
              taskId: task.task_id,
              toolUseId: task.tool_use_id,
              background: task.is_backgrounded,
              state: "running",
            })
            bump(types, task.subagent_type ?? "unknown")
            spawnEvents.push(index)
            if (task.subagent_type !== undefined) agentTypes.set(task.task_id, task.subagent_type)
          } else {
            // The same agent started again: a resume with its own tool call and its own end.
            resumes += 1
            known.toolUseId = task.tool_use_id
            known.background = task.is_backgrounded
            known.state = "running"
          }
        }
        return
      }
      const notification = taskNotification(event)
      if (Option.isSome(notification)) {
        const open = tasks.get(notification.value.task_id)
        if (open?.state === "running") open.state = notification.value.status
        return
      }
      const denied = permissionDenied(event)
      if (Option.isSome(denied)) {
        denialEvents += 1
        denialEventIndexes.push(index)
        bump(denials, denied.value.tool_name ?? "unknown")
        return
      }
      if (Option.isSome(initEvent(event))) {
        inits += 1
        const part = open()
        part.seen = true
        if (part.init === undefined && Option.isSome(at)) part.init = at.value
        return
      }
      const user = toolResultEvent(event)
      if (Option.isSome(user)) {
        if (user.value.agent_id === undefined && (user.value.parent_tool_use_id ?? null) === null) {
          if (Option.isSome(at)) {
            const part = open()
            part.seen = true
            part.lastRoot = Math.max(part.lastRoot ?? at.value, at.value)
            part.lastRootEvent = index
          }
        }
        if (Array.isArray(user.value.message.content))
          for (const item of user.value.message.content) {
            const block = toolResultBlock(item)
            if (Option.isNone(block)) continue
            if (resumeCallIds.has(block.value.tool_use_id) && refusedResume(block.value.content))
              refusedResumes += 1
            // A background agent's own tool call returns at once; only a foreground one ends with it.
            const task = [...tasks.values()].find(
              (candidate) =>
                candidate.toolUseId === block.value.tool_use_id &&
                candidate.background !== true &&
                candidate.state === "running",
            )
            if (task !== undefined)
              task.state = block.value.is_error === true ? "failed" : "completed"
          }
      }
    },
    transcript: ({ agentId, type, text }) => {
      withTranscript.add(agentId)
      if (type !== undefined && !agentTypes.has(agentId)) agentTypes.set(agentId, type)
      for (const line of text.split("\n")) {
        const parsed = transcriptLine(line)
        if (Option.isNone(parsed)) continue
        const { message, timestamp } = parsed.value
        const known = messages.has(message.id)
        const at = time(timestamp)
        // A call the stream never showed is placed by when it was made: its part and the event it
        // followed, so the parts and the phases count it where it happened.
        track(
          message.id,
          message.model,
          message.usage,
          { agent: agentId, type: agentTypes.get(agentId) },
          known || at === undefined ? Math.max(0, ends.length - 1) : eventAtTime(at),
          true,
          known || at === undefined ? undefined : partAtTime(at),
        )
      }
    },
    finish: (timing) => {
      const models: Record<string, ModelSpend> = {}
      const table = result?.modelUsage
      // The output the stream shows of each model: the messages that ended with a final count.
      const shown: Record<string, number> = {}
      for (const message of messages.values())
        if (message.final) shown[message.model] = (shown[message.model] ?? 0) + message.output
      if (table !== undefined && Object.keys(table).length > 0) {
        for (const [model, usage] of Object.entries(table)) {
          const output = amount(usage.outputTokens)
          const cacheCreation = amount(usage.cacheCreationInputTokens)
          const write1h = usage.cacheCreationEphemeral1hInputTokens
          const write5m = usage.cacheCreationEphemeral5mInputTokens
          models[model] = {
            input: amount(usage.inputTokens),
            output,
            cacheCreation,
            cacheRead: amount(usage.cacheReadInputTokens),
            costUsd: usage.costUSD === undefined ? null : amount(usage.costUSD),
            ...(write1h === undefined && write5m === undefined
              ? {}
              : {
                  cacheCreation5m: amount(write5m),
                  cacheCreation1h: amount(write1h),
                }),
            ...(usage.thinkingTokens === undefined
              ? {}
              : { thinking: amount(usage.thinkingTokens) }),
            outputNotInStream: Math.max(0, output - (shown[model] ?? 0)),
          }
        }
      } else {
        for (const message of messages.values()) {
          const spend: ModelSpend = {
            input: message.input,
            output: message.output,
            cacheCreation: message.cacheCreation,
            cacheRead: message.cacheRead,
            cacheCreation5m: message.cacheCreation - message.cacheCreation1h,
            cacheCreation1h: message.cacheCreation1h,
            costUsd: null,
          }
          models[message.model] =
            models[message.model] === undefined ? spend : add(models[message.model] ?? spend, spend)
        }
      }
      const spends = Object.values(models)
      const summed =
        spends.length > 0
          ? {
              input: Math.round(sum(spends.map((spend) => spend.input))),
              output: Math.round(sum(spends.map((spend) => spend.output))),
              cacheCreation: Math.round(sum(spends.map((spend) => spend.cacheCreation))),
              cacheRead: Math.round(sum(spends.map((spend) => spend.cacheRead))),
            }
          : {
              input: Math.round(amount(result?.usage?.input_tokens)),
              output: Math.round(amount(result?.usage?.output_tokens)),
              cacheCreation: Math.round(amount(result?.usage?.cache_creation_input_tokens)),
              cacheRead: Math.round(amount(result?.usage?.cache_read_input_tokens)),
            }
      const count = (state: TaskState) =>
        [...tasks.values()].filter((task) => task.state === state).length
      // The denials of every result (each counts its own stretch); the events when there is no list.
      const byTool: Record<string, number> = {}
      if (denialLists === 0) Object.assign(byTool, denials)
      else for (const tool of resultDenials) bump(byTool, tool)

      // The calls, the parts and the agents, priced message by message.
      const all = [...messages.values()]
      const wallMs = timing?.endMs ?? (firstAt === undefined ? null : (lastAt ?? firstAt) - firstAt)
      const closed = parts.filter((part) => part.seen)
      const partMetrics = closed.map((part, position): PartMetrics => {
        const next = closed[position + 1]
        const wait =
          part.lastRoot === undefined || next?.init === undefined
            ? null
            : Math.max(0, next.init - part.lastRoot)
        const own = all.filter((message) => message.part === position)
        return {
          turns: amount(part.turns),
          rootActiveMs: part.rootActiveMs === null ? null : amount(part.rootActiveMs),
          waitMs: wait,
          calls: own.length,
          costUsd: sumCosts(own.map(messageCost)),
        }
      })
      const agentIds = [...new Set(all.flatMap((message) => message.agent ?? []))]
      const agents = agentIds.map((agentId): AgentSpend => {
        const own = all.filter((message) => message.agent === agentId)
        const allFinal = own.every((message) => message.final)
        const first = own[0]
        return {
          agentId,
          type: first?.type ?? agentTypes.get(agentId) ?? null,
          model: first?.model ?? "unknown",
          calls: own.length,
          input: sum(own.map((message) => message.input)),
          cacheCreation5m: sum(
            own.map((message) => message.cacheCreation - message.cacheCreation1h),
          ),
          cacheCreation1h: sum(own.map((message) => message.cacheCreation1h)),
          cacheRead: sum(own.map((message) => message.cacheRead)),
          output: allFinal ? sum(own.map((message) => message.output)) : null,
          costUsd: sumCosts(own.map(messageCost)),
          ...(withTranscript.has(agentId) ? { transcript: true } : {}),
        }
      })
      // The main agent and each subagent type, summed over their calls.
      const roleOf = (message: Message) =>
        message.agent === undefined
          ? ROOT_ROLE
          : (message.type ?? agentTypes.get(message.agent) ?? UNTYPED_ROLE)
      const roles: Record<string, RoleSpend> = {}
      for (const role of new Set(all.map(roleOf))) {
        const own = all.filter((message) => roleOf(message) === role)
        roles[role] = {
          agents: role === ROOT_ROLE ? 1 : new Set(own.map((message) => message.agent)).size,
          calls: own.length,
          input: sum(own.map((message) => message.input)),
          cacheCreation5m: sum(
            own.map((message) => message.cacheCreation - message.cacheCreation1h),
          ),
          cacheCreation1h: sum(own.map((message) => message.cacheCreation1h)),
          cacheRead: sum(own.map((message) => message.cacheRead)),
          output: own.every((message) => message.final)
            ? sum(own.map((message) => message.output))
            : null,
          costUsd: sumCosts(own.map(messageCost)),
        }
      }
      const missing = Object.entries(models).map(([model, spend]) =>
        spend.outputNotInStream === undefined
          ? null
          : spend.outputNotInStream === 0
            ? 0
            : priced(model, {
                input: 0,
                output: spend.outputNotInStream,
                cacheCreation: 0,
                cacheCreation1h: 0,
                cacheRead: 0,
              }),
      )
      const rootCalls = all.filter((message) => message.agent === undefined).length
      const waitMs =
        wallMs === null || rootActiveMs === null ? null : Math.max(0, wallMs - rootActiveMs)
      return {
        models,
        tokens: summed,
        costUsd: result?.total_cost_usd === undefined ? null : amount(result.total_cost_usd),
        turns: amount(sum(parts.map((part) => part.turns))),
        wakes: Math.max(0, results - 1),
        wallMs: wallMs === null ? null : amount(wallMs),
        rootActiveMs: rootActiveMs === null ? null : amount(rootActiveMs),
        waitMs,
        apiMs: result?.duration_api_ms === undefined ? null : amount(result.duration_api_ms),
        calls: { root: rootCalls, subagent: all.length - rootCalls },
        subagents: {
          spawned: tasks.size,
          completed: count("completed"),
          failed: count("failed"),
          stopped: count("stopped"),
          unfinished: count("running"),
          byType: types,
          resumed: resumes,
          resumeFailed: refusedResumes,
        },
        agents,
        roles,
        ...(options.transcripts === true
          ? {
              transcripts: {
                used: withTranscript.size,
                missing: [...tasks.keys()].filter((id) => !withTranscript.has(id)).length,
              },
            }
          : {}),
        parts: partMetrics,
        pricing: {
          streamUsd: sumCosts(all.map(messageCost)),
          outputNotInStreamUsd: missing.length === 0 ? null : sumCosts(missing),
        },
        permissionDenials: {
          total: denialLists === 0 ? denialEvents : resultDenials.length,
          byTool,
        },
        ...(timing === undefined ? {} : { idle: idleGaps(ends, timing) }),
      }
    },
    phases: (timing) => {
      const arrivals = arrivalsOf(ends, timing)
      // The first line of each phase, in the order the visions first showed; the stretch before the
      // first of them always exists.
      const starts: Array<{ vision: number | null; event: number }> = [
        { vision: null, event: 0 },
        ...[...firstSeen]
          .map(([vision, event]) => ({ vision, event }))
          .toSorted((a, b) => a.event - b.event || a.vision - b.vision),
      ]
      return starts.map(({ vision, event }, position): Phase => {
        const next = starts[position + 1]?.event ?? Number.POSITIVE_INFINITY
        const within = (at: number) => at >= event && at < next
        const spent = { input: 0, output: 0, cacheCreation: 0, cacheRead: 0 }
        let count = 0
        for (const message of messages.values()) {
          if (!within(message.event)) continue
          count += 1
          spent.input += message.input
          spent.output += message.output
          spent.cacheCreation += message.cacheCreation
          spent.cacheRead += message.cacheRead
        }
        let idleGapCount = 0
        let idleMs = 0
        // The last entry of the arrivals is the session's end, which belongs to the last phase.
        for (let line = Math.max(1, event); line < Math.min(next, arrivals.length); line += 1) {
          const gap = gapBefore(arrivals, line)
          if (gap === 0) continue
          idleGapCount += 1
          idleMs += gap
        }
        return {
          vision,
          startMs: position === 0 ? 0 : (arrivals[event] ?? 0),
          endMs:
            position + 1 < starts.length
              ? (arrivals[starts[position + 1]?.event ?? 0] ?? timing.endMs)
              : timing.endMs,
          stream: {
            tokens: {
              input: Math.round(spent.input),
              output: Math.round(spent.output),
              cacheCreation: Math.round(spent.cacheCreation),
              cacheRead: Math.round(spent.cacheRead),
            },
            messages: count,
            subagentsSpawned: spawnEvents.filter(within).length,
            denials: denialEventIndexes.filter(within).length,
            idleGaps: idleGapCount,
            idleMs,
          },
        }
      })
    },
  }
}

/**
 * When each line of the stream arrived, in milliseconds from the session's start: the first sample
 * whose size reaches the line's end, and the session's end as a last entry.
 */
const arrivalsOf = (ends: ReadonlyArray<number>, timing: StreamTiming) => {
  const arrivals: Array<number> = []
  let sample = 0
  for (const end of ends) {
    while (sample < timing.samples.length && (timing.samples[sample]?.bytes ?? 0) < end) sample += 1
    arrivals.push(timing.samples[sample]?.atMs ?? timing.endMs)
  }
  arrivals.push(timing.endMs)
  return arrivals
}

/** The gap before the line at `index`, when it is long enough to count as one; else 0. */
const gapBefore = (arrivals: ReadonlyArray<number>, index: number) => {
  const gap = (arrivals[index] ?? 0) - (arrivals[index - 1] ?? 0)
  return gap < IDLE_GAP_MS ? 0 : gap
}

/**
 * The silences of a stream (see {@link arrivalsOf}); a silence of {@link IDLE_GAP_MS} or more is a
 * gap. The samples are coarse (a few seconds), which a gap of a minute tolerates.
 */
const idleGaps = (ends: ReadonlyArray<number>, timing: StreamTiming) => {
  const arrivals = arrivalsOf(ends, timing)
  let gaps = 0
  let totalMs = 0
  let longestMs = 0
  for (let index = 1; index < arrivals.length; index += 1) {
    const gap = gapBefore(arrivals, index)
    if (gap === 0) continue
    gaps += 1
    totalMs += gap
    longestMs = Math.max(longestMs, gap)
  }
  return { thresholdMs: IDLE_GAP_MS, gaps, totalMs, longestMs }
}

/** The text of a run's `metrics.json`: the session's measurements with the run's id. */
export const encodeMetrics = (runId: string, session: SessionMetrics) =>
  Schema.encodeUnknownEffect(Schema.fromJsonString(Metrics))(
    { schemaVersion: 1, runId, ...session },
    { onExcessProperty: "error" },
  ).pipe(
    Effect.map((text) => `${JSON.stringify(JSON.parse(text), null, 2)}\n`),
    Effect.mapError((error) => new RecordInvalid({ path: runId, detail: error.message })),
  )

/** Decodes the text of a `metrics.json`, refusing an unknown field. */
export const decodeMetrics = (path: string, text: string) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(Metrics), { onExcessProperty: "error" })(
    text,
  ).pipe(Effect.mapError((error) => new RecordInvalid({ path, detail: error.message })))
