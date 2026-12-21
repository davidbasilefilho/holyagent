import { Effect, Option, Schema } from "effect"

import { RecordInvalid } from "./errors.ts"
import { type StreamSlice, Tokens, VISION_COUNT } from "./schema.ts"

/**
 * A silence in the session's stream at least this long counts as an idle gap: the session waits for
 * a model, a tool or an agent and nothing arrives.
 */
export const IDLE_GAP_MS = 60_000

const Amount = Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0))
const Name = Schema.String.check(Schema.isNonEmpty())

/** What one model spent in a session: tokens and the cost the session reported for it. */
export const ModelSpend = Schema.Struct({
  input: Amount,
  output: Amount,
  cacheCreation: Amount,
  cacheRead: Amount,
  /** Null when the stream gave no cost for the model (a session that wrote no result). */
  costUsd: Schema.NullOr(Amount),
})
/** What one model spent in a session. */
export type ModelSpend = typeof ModelSpend.Type

/**
 * The measurements of one session, read from its stream into numbers, model ids and enums. It holds
 * no text of the stream: no prompt, answer, command, path or tool input.
 */
export const SessionMetrics = Schema.Struct({
  /** Spend by model id; the main model and every subagent's model are in it. */
  models: Schema.Record(Schema.String, ModelSpend),
  /** The tokens of every model together, which the manifest records. */
  tokens: Tokens,
  /** The cost of the whole session as the session reported it; null when it reported none. */
  costUsd: Schema.NullOr(Amount),
  turns: Amount,
  /** Results the session wrote after its first: each is a wake of the main agent. */
  wakes: Amount,
  /** The session's own wall time and the time it spent in API calls, when it reported them. */
  durationMs: Schema.NullOr(Amount),
  apiMs: Schema.NullOr(Amount),
  subagents: Schema.Struct({
    spawned: Amount,
    completed: Amount,
    failed: Amount,
    stopped: Amount,
    /** Spawned and never reported finished: work the session may have lost. */
    unfinished: Amount,
    /** How many of each subagent type were spawned. */
    byType: Schema.Record(Schema.String, Amount),
  }),
  permissionDenials: Schema.Struct({
    total: Amount,
    byTool: Schema.Record(Schema.String, Amount),
  }),
  /** Silences of the stream; absent when the runner could not time the stream. */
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
})

const ModelUsage = Schema.Struct({
  inputTokens: Schema.optionalKey(Schema.Number),
  outputTokens: Schema.optionalKey(Schema.Number),
  cacheReadInputTokens: Schema.optionalKey(Schema.Number),
  cacheCreationInputTokens: Schema.optionalKey(Schema.Number),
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

const AssistantEvent = Schema.Struct({
  type: Schema.Literal("assistant"),
  message: Schema.Struct({
    id: Schema.optionalKey(Schema.String),
    model: Schema.optionalKey(Schema.String),
    usage: Schema.optionalKey(Usage),
    content: Schema.optionalKey(Schema.Unknown),
  }),
})

const ToolUseBlock = Schema.Struct({
  type: Schema.Literal("tool_use"),
  name: Schema.String,
  input: Schema.Record(Schema.String, Schema.Unknown),
})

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

const ToolResultEvent = Schema.Struct({
  type: Schema.Literal("user"),
  message: Schema.Struct({ content: Schema.Unknown }),
})

const ToolResultBlock = Schema.Struct({
  type: Schema.Literal("tool_result"),
  tool_use_id: Schema.String,
  is_error: Schema.optionalKey(Schema.Boolean),
})

const resultEvent = Schema.decodeUnknownOption(ResultEvent)
const assistantEvent = Schema.decodeUnknownOption(AssistantEvent)
const taskStarted = Schema.decodeUnknownOption(TaskStarted)
const taskNotification = Schema.decodeUnknownOption(TaskNotification)
const permissionDenied = Schema.decodeUnknownOption(PermissionDenied)
const toolResultEvent = Schema.decodeUnknownOption(ToolResultEvent)
const toolResultBlock = Schema.decodeUnknownOption(ToolResultBlock)
const toolUseBlock = Schema.decodeUnknownOption(ToolUseBlock)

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

const amount = (value: number | undefined) =>
  value === undefined || !Number.isFinite(value) || value < 0 ? 0 : value

type TaskState = "running" | "completed" | "failed" | "stopped"

interface Task {
  readonly taskId: string
  readonly toolUseId: string | undefined
  readonly background: boolean | undefined
  state: TaskState
}

/** Reads the events of one session's stream, in order, into its {@link SessionMetrics}. */
export interface MetricsReader {
  /** Takes the next event of the stream and the byte offset at which its line ends. */
  readonly add: (event: unknown, endByte: number) => void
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
  costUsd: to.costUsd === null || from.costUsd === null ? null : to.costUsd + from.costUsd,
})

/**
 * Starts reading a session's stream. The tokens and the cost come from the last result event's
 * per-model table, which covers every model the session used, subagents included (both are
 * cumulative); the turns and the wall time are the sums over every result, since each resumption's
 * result counts only its own stretch; a session that wrote no result (one stopped by its time
 * limit) is summed from its assistant messages instead, each message once, with no cost. A subagent
 * is spawned by a `task_started` event of kind `local_agent`, and it finishes by a
 * `task_notification` (a background agent) or by the result of the tool call that started it (a
 * foreground one).
 */
export const createMetricsReader = (): MetricsReader => {
  let result: typeof ResultEvent.Type | undefined
  let results = 0
  // Each resumption ends with a result that counts only its own stretch of turns and of wall time.
  let turns = 0
  let wallMs: number | null = null
  const messages = new Map<string, { model: string; spend: ModelSpend; event: number }>()
  const tasks: Array<Task> = []
  // For the phases: the event each vision first showed in, and the events of each kind.
  const firstSeen = new Map<number, number>()
  const spawnEvents: Array<number> = []
  const denialEventIndexes: Array<number> = []
  const types: Record<string, number> = {}
  const denials: Record<string, number> = {}
  let denialEvents = 0
  const ends: Array<number> = []
  return {
    add: (event, endByte) => {
      const index = ends.length
      ends.push(endByte)
      const final = resultEvent(event)
      if (Option.isSome(final)) {
        result = final.value
        results += 1
        turns += final.value.num_turns ?? 0
        if (final.value.duration_ms !== undefined) wallMs = (wallMs ?? 0) + final.value.duration_ms
        return
      }
      const assistant = assistantEvent(event)
      if (Option.isSome(assistant)) {
        const { id, model, usage, content } = assistant.value.message
        for (const vision of visionsNamed(content)) firstSeen.getOrInsert(vision, index)
        if (id !== undefined && model !== undefined && usage !== undefined)
          messages.set(id, {
            model,
            // A message is spent where it began; its later events carry the same usage again.
            event: messages.get(id)?.event ?? index,
            spend: {
              input: amount(usage.input_tokens),
              output: amount(usage.output_tokens),
              cacheCreation: amount(usage.cache_creation_input_tokens),
              cacheRead: amount(usage.cache_read_input_tokens),
              costUsd: null,
            },
          })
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
          tasks.push({
            taskId: task.task_id,
            toolUseId: task.tool_use_id,
            background: task.is_backgrounded,
            state: "running",
          })
          bump(types, task.subagent_type ?? "unknown")
          spawnEvents.push(index)
        }
        return
      }
      const notification = taskNotification(event)
      if (Option.isSome(notification)) {
        const open = tasks.findLast(
          (task) => task.taskId === notification.value.task_id && task.state === "running",
        )
        if (open !== undefined) open.state = notification.value.status
        return
      }
      const denied = permissionDenied(event)
      if (Option.isSome(denied)) {
        denialEvents += 1
        denialEventIndexes.push(index)
        bump(denials, denied.value.tool_name ?? "unknown")
        return
      }
      const user = toolResultEvent(event)
      if (Option.isSome(user) && Array.isArray(user.value.message.content)) {
        for (const item of user.value.message.content) {
          const block = toolResultBlock(item)
          if (Option.isNone(block)) continue
          // A background agent's own tool call returns at once; only a foreground one ends with it.
          const task = tasks.find(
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
    finish: (timing) => {
      const models: Record<string, ModelSpend> = {}
      const table = result?.modelUsage
      if (table !== undefined && Object.keys(table).length > 0) {
        for (const [model, usage] of Object.entries(table))
          models[model] = {
            input: amount(usage.inputTokens),
            output: amount(usage.outputTokens),
            cacheCreation: amount(usage.cacheCreationInputTokens),
            cacheRead: amount(usage.cacheReadInputTokens),
            costUsd: usage.costUSD === undefined ? null : amount(usage.costUSD),
          }
      } else {
        for (const { model, spend } of messages.values())
          models[model] = models[model] === undefined ? spend : add(models[model], spend)
      }
      const spends = Object.values(models)
      const summed =
        spends.length > 0
          ? {
              input: Math.round(spends.reduce((sum, spend) => sum + spend.input, 0)),
              output: Math.round(spends.reduce((sum, spend) => sum + spend.output, 0)),
              cacheCreation: Math.round(
                spends.reduce((sum, spend) => sum + spend.cacheCreation, 0),
              ),
              cacheRead: Math.round(spends.reduce((sum, spend) => sum + spend.cacheRead, 0)),
            }
          : {
              input: Math.round(amount(result?.usage?.input_tokens)),
              output: Math.round(amount(result?.usage?.output_tokens)),
              cacheCreation: Math.round(amount(result?.usage?.cache_creation_input_tokens)),
              cacheRead: Math.round(amount(result?.usage?.cache_read_input_tokens)),
            }
      const count = (state: TaskState) => tasks.filter((task) => task.state === state).length
      const denialList = result?.permission_denials
      const byTool: Record<string, number> = {}
      if (denialList === undefined) Object.assign(byTool, denials)
      else for (const denial of denialList) bump(byTool, denial.tool_name ?? "unknown")
      return {
        models,
        tokens: summed,
        costUsd: result?.total_cost_usd === undefined ? null : amount(result.total_cost_usd),
        turns: amount(turns),
        wakes: Math.max(0, results - 1),
        durationMs: wallMs === null ? null : amount(wallMs),
        apiMs: result?.duration_api_ms === undefined ? null : amount(result.duration_api_ms),
        subagents: {
          spawned: tasks.length,
          completed: count("completed"),
          failed: count("failed"),
          stopped: count("stopped"),
          unfinished: count("running"),
          byType: types,
        },
        permissionDenials: {
          total: denialList === undefined ? denialEvents : denialList.length,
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
          spent.input += message.spend.input
          spent.output += message.spend.output
          spent.cacheCreation += message.spend.cacheCreation
          spent.cacheRead += message.spend.cacheRead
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
