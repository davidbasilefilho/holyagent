import { Effect, Schema } from "effect"

import { addDists, type Dist, distOf, LatencySource, observe } from "./histogram.ts"
import {
  addDays,
  addUsage,
  agentType,
  type Agents,
  type Counts,
  type DayTotals,
  type Environment,
  FINAL_AFTER_MS,
  type Harness,
  emptyHistograms,
  hookEvent,
  type HookEvent,
  invalidRecord,
  isVersion,
  IsoTime,
  type KindTotals,
  type Latency,
  type LatencyClass,
  MAX_PROMPT_ROWS,
  modelId,
  NO_DAY,
  NO_KIND_TOTALS,
  NO_USAGE,
  type Os,
  type PromptKind,
  type PromptRow,
  SCHEMA_VERSION,
  type Session,
  sessionKey,
  type TelemetryRecordInvalid,
  Tokens,
  toolKind,
  type ToolKind,
  type Usage,
  usageTokens,
  validateSession,
} from "./session.ts"

// --- Neutral events -----------------------------------------------------------------------------

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

/**
 * How a person's message reached the agent: `idle` while it was not running (it opens a prompt),
 * `running` while it ran (steering, which opens none), `autonomous` for work the harness or an
 * agent started itself (it adds an autonomous turn to the latest prompt).
 */
export const Delivery = Schema.Literals(["idle", "running", "autonomous"])
/** One delivery. */
export type Delivery = typeof Delivery.Type

/**
 * The neutral events a collector reads a harness's session files into. Free text a collector passes
 * (a tool name, a hook event, an agent type, a model id, an id that pairs a start with its end) is
 * mapped to a closed list or hashed away by {@link buildSession}; none of it reaches the file.
 */
export const SessionEvent = Schema.Union([
  Schema.Struct({ at: IsoTime, kind: Schema.Literal("input"), delivery: Delivery }),
  Schema.Struct({
    at: IsoTime,
    kind: Schema.Literal("request"),
    /** The host's id of the request, so a request a resumed transcript copied counts once. */
    id: Schema.optionalKey(Schema.String),
    model: Schema.String,
    tokens: Tokens,
    cacheWrite1h: Count,
    speed: Schema.optionalKey(Schema.String),
    geo: Schema.optionalKey(Schema.String),
    /** True for a request of a subagent, false for the main thread's. */
    agent: Schema.Boolean,
  }),
  Schema.Struct({
    at: IsoTime,
    kind: Schema.Literal("toolStart"),
    id: Schema.String,
    tool: Schema.String,
  }),
  Schema.Struct({
    at: IsoTime,
    kind: Schema.Literal("toolEnd"),
    id: Schema.String,
    error: Schema.Boolean,
    durationMs: Schema.optionalKey(Count),
    source: Schema.optionalKey(LatencySource),
  }),
  Schema.Struct({
    at: IsoTime,
    kind: Schema.Literal("hook"),
    event: Schema.String,
    durationMs: Count,
    source: Schema.optionalKey(LatencySource),
  }),
  Schema.Struct({
    at: IsoTime,
    kind: Schema.Literal("agentStart"),
    id: Schema.String,
    type: Schema.String,
  }),
  Schema.Struct({
    at: IsoTime,
    kind: Schema.Literal("agentEnd"),
    id: Schema.String,
    outcome: Schema.Literals(["completed", "failed", "stopped"]),
  }),
  Schema.Struct({ at: IsoTime, kind: Schema.Literal("compaction") }),
  Schema.Struct({ at: IsoTime, kind: Schema.Literal("interrupt") }),
  Schema.Struct({
    at: IsoTime,
    kind: Schema.Literal("stop"),
    /** The exact duration of the run that stops here, when the host records it. */
    durationMs: Schema.optionalKey(Count),
    /** The time to the first model token of that run, when the host records it. */
    firstTokenMs: Schema.optionalKey(Count),
    source: Schema.optionalKey(LatencySource),
  }),
])
/** One neutral event. */
export type SessionEvent = typeof SessionEvent.Type

/** A request event. */
export type RequestEvent = Extract<SessionEvent, { readonly kind: "request" }>

// --- Pricing ------------------------------------------------------------------------------------

/**
 * What a price gives for one request: `priced` (every token has a price), `partial` (the part that
 * has one) or `unpriced` (no amount, never 0), the cost in micro-dollars, and the `retrieved` date
 * of the price rows used.
 */
export interface PricedRequest {
  readonly status: "priced" | "partial" | "unpriced"
  readonly costMicros: number
  readonly retrieved?: string | undefined
}

/** Prices one request at a time, never an aggregate. */
export type Pricer = (request: RequestEvent) => PricedRequest

/** The pricer used until a price table is given: every request `unpriced`, its tokens kept. */
export const UNPRICED: Pricer = () => ({ status: "unpriced", costMicros: 0 })

// --- Building -----------------------------------------------------------------------------------

/** What {@link buildSession} turns into a session file. */
export interface BuildInput {
  readonly harness: Harness
  /** The host's own session id; only its hash, the session key, reaches the file. */
  readonly hostSessionId: string
  readonly machine: string
  readonly environment: Environment
  readonly os: Os
  readonly versions: { readonly holyagent: string; readonly host?: string | undefined }
  /** When the file is made, as an ISO UTC time. */
  readonly collectedAt: string
  readonly events: ReadonlyArray<unknown>
  /** Where timestamps-derived latencies come from; `rollout` for Codex, else `transcript`. */
  readonly source?: LatencySource | undefined
  readonly price?: Pricer | undefined
}

interface Row {
  readonly at: string
  readonly kind: PromptKind
  activeMs: number
  steering: number
  autonomousTurns: number
  toolCalls: number
  usage: Usage
}

const requestUsage = (event: RequestEvent, priced: PricedRequest): Usage => {
  const cost =
    priced.status === "unpriced" ? 0 : Math.max(0, Math.round(Number(priced.costMicros) || 0))
  return {
    calls: 1,
    uncachedInput: event.tokens.uncachedInput,
    cacheRead: event.tokens.cacheRead,
    cacheWrite: event.tokens.cacheWrite,
    cacheWrite1h: Math.min(event.cacheWrite1h, event.tokens.cacheWrite),
    output: event.tokens.output,
    costMicros: cost,
    pricedCalls: priced.status === "priced" ? 1 : 0,
    partialCalls: priced.status === "partial" ? 1 : 0,
    unpricedCalls: priced.status === "unpriced" ? 1 : 0,
  }
}

const bump = <K extends string>(map: Partial<Record<K, number>>, key: K): void => {
  map[key] = (map[key] ?? 0) + 1
}

const addDistAt = <K extends string>(map: Partial<Record<K, Dist>>, key: K, dist: Dist): void => {
  const known = map[key]
  map[key] = known === undefined ? dist : addDists(known, dist)
}

const DAY_PREFIX = 10

const dayOf = (at: string): string => at.slice(0, DAY_PREFIX)

const cacheHit = (usage: Usage): number | undefined => {
  const input = usage.uncachedInput + usage.cacheRead + usage.cacheWrite
  return input === 0 ? undefined : usage.cacheRead / input
}

/**
 * Folds one session's neutral events into its session file (see "Counting prompts" in
 * `docs/maintain/telemetry-v2.md`). An `idle` message opens a prompt row, `first` for the session's
 * first and `followUp` after; `running` is steering, which opens no row and adds to the prompt in
 * progress; `autonomous` adds an autonomous turn, its tokens and its time to the latest row (or to
 * the usage alone when there is none). A prompt's time is the sum of its active stretches: from the
 * message (or an autonomous start) to the last entry before the agent stops, or the exact duration
 * a `stop` event carries, so the time a person spends reading is in no latency. Every value written
 * is a count, a time, a model id that `modelId` keeps, or a name mapped to its closed list. Fails
 * with `TelemetryRecordInvalid` when an event or the result breaks its schema.
 */
export const buildSession = (input: BuildInput): Effect.Effect<Session, TelemetryRecordInvalid> =>
  Schema.decodeUnknownEffect(Schema.Array(SessionEvent), {
    onExcessProperty: "error",
    errors: "first",
  })(input.events).pipe(
    Effect.mapError(invalidRecord("events")),
    Effect.filterOrFail(
      (events) => events.length > 0,
      () => invalidRecord("events")({ message: "a session has at least one event" }),
    ),
    Effect.map((events) => fold(input, events)),
    Effect.flatMap(validateSession),
  )

const fold = (input: BuildInput, unsorted: ReadonlyArray<SessionEvent>): unknown => {
  const price = input.price ?? UNPRICED
  const source: LatencySource =
    input.source ?? (input.harness === "codex" ? "rollout" : "transcript")
  const events = unsorted
    .map((event, order) => ({ event, order, time: Date.parse(event.at) }))
    .toSorted((a, b) => a.time - b.time || a.order - b.order)

  const prompts = { first: 0, followUp: 0, steering: 0, autonomousTurns: 0 }
  let usage = NO_USAGE
  let mainUsage = NO_USAGE
  let agentUsage = NO_USAGE
  const models: Record<string, Usage> = {}
  const byDay: Record<string, DayTotals> = {}
  const rows: Array<Row> = []
  let current: Row | undefined
  let segmentStart: number | undefined
  let segmentLast = 0
  let segmentExact: number | undefined
  let newestRetrieved: string | null = null
  const seenRequests = new Set<string>()
  const openTools = new Map<string, { readonly time: number; readonly kind: ToolKind }>()
  const openAgents = new Map<string, number>()
  const latency: {
    prompt?: Dist
    tool?: Dist
    hook?: Dist
    agent?: Dist
    firstToken?: Dist
    toolByKind: Partial<Record<ToolKind, Dist>>
    hookByEvent: Partial<Record<HookEvent, Dist>>
  } = { toolByKind: {}, hookByEvent: {} }
  const addClass = (name: LatencyClass, dist: Dist): void => {
    const known = latency[name]
    latency[name] = known === undefined ? dist : addDists(known, dist)
  }
  const toolCalls: Partial<Record<ToolKind, number>> = {}
  const toolErrors: Partial<Record<ToolKind, number>> = {}
  const hookRuns: Partial<Record<HookEvent, number>> = {}
  let compactions = 0
  let interrupts = 0
  const agents = { spawned: 0, completed: 0, failed: 0, stopped: 0 }
  const byType: Record<string, number> = {}

  const addDay = (day: string, totals: DayTotals): void => {
    byDay[day] = addDays(byDay[day] ?? NO_DAY, totals)
  }
  const closeSegment = (): void => {
    if (current !== undefined && segmentStart !== undefined)
      current.activeMs += segmentExact ?? Math.max(0, segmentLast - segmentStart)
    segmentStart = undefined
    segmentExact = undefined
  }
  const openSegment = (time: number): void => {
    if (segmentStart !== undefined) return
    segmentStart = time
    segmentLast = time
  }

  for (const { event, time } of events) {
    if (segmentStart !== undefined) segmentLast = time
    switch (event.kind) {
      case "input": {
        if (event.delivery === "idle") {
          closeSegment()
          const kind: PromptKind = prompts.first === 0 && rows.length === 0 ? "first" : "followUp"
          prompts[kind] += 1
          current = {
            at: event.at,
            kind,
            activeMs: 0,
            steering: 0,
            autonomousTurns: 0,
            toolCalls: 0,
            usage: NO_USAGE,
          }
          rows.push(current)
          addDay(dayOf(event.at), { prompts: 1, usage: NO_USAGE })
          openSegment(time)
        } else if (event.delivery === "running") {
          prompts.steering += 1
          if (current !== undefined) {
            current.steering += 1
            openSegment(time)
          }
        } else {
          prompts.autonomousTurns += 1
          if (current !== undefined) {
            current.autonomousTurns += 1
            openSegment(time)
          }
        }
        break
      }
      case "request": {
        if (event.id !== undefined) {
          if (seenRequests.has(event.id)) break
          seenRequests.add(event.id)
        }
        const priced = price(event)
        if (
          priced.status !== "unpriced" &&
          typeof priced.retrieved === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(priced.retrieved) &&
          (newestRetrieved === null || priced.retrieved > newestRetrieved)
        )
          newestRetrieved = priced.retrieved
        const one = requestUsage(event, priced)
        usage = addUsage(usage, one)
        if (event.agent) agentUsage = addUsage(agentUsage, one)
        else mainUsage = addUsage(mainUsage, one)
        const model = modelId(event.model)
        models[model] = addUsage(
          Object.hasOwn(models, model) ? (models[model] ?? NO_USAGE) : NO_USAGE,
          one,
        )
        if (current === undefined) addDay(dayOf(event.at), { prompts: 0, usage: one })
        else {
          current.usage = addUsage(current.usage, one)
          addDay(dayOf(current.at), { prompts: 0, usage: one })
        }
        break
      }
      case "toolStart": {
        const kind = toolKind(event.tool)
        bump(toolCalls, kind)
        if (current !== undefined) current.toolCalls += 1
        openTools.set(event.id, { time, kind })
        break
      }
      case "toolEnd": {
        const start = openTools.get(event.id)
        openTools.delete(event.id)
        const kind = start?.kind ?? "other"
        if (event.error) bump(toolErrors, kind)
        const ms = event.durationMs ?? (start === undefined ? undefined : time - start.time)
        if (ms !== undefined) {
          const dist = distOf(ms, event.source ?? source)
          addClass("tool", dist)
          addDistAt(latency.toolByKind, kind, dist)
        }
        break
      }
      case "hook": {
        const name = hookEvent(event.event)
        bump(hookRuns, name)
        const dist = distOf(event.durationMs, event.source ?? source)
        addClass("hook", dist)
        addDistAt(latency.hookByEvent, name, dist)
        break
      }
      case "agentStart": {
        if (openAgents.has(event.id)) break
        agents.spawned += 1
        const type = agentType(event.type)
        byType[type] = (byType[type] ?? 0) + 1
        openAgents.set(event.id, time)
        break
      }
      case "agentEnd": {
        const start = openAgents.get(event.id)
        if (start === undefined) break
        openAgents.delete(event.id)
        agents[event.outcome] += 1
        addClass("agent", distOf(time - start, source))
        break
      }
      case "compaction":
        compactions += 1
        break
      case "interrupt":
        interrupts += 1
        break
      case "stop": {
        if (event.durationMs !== undefined && segmentStart !== undefined)
          segmentExact = event.durationMs
        if (event.firstTokenMs !== undefined)
          addClass("firstToken", distOf(event.firstTokenMs, event.source ?? source))
        closeSegment()
        break
      }
    }
  }
  closeSegment()

  let histograms = emptyHistograms()
  const promptTotals: Record<PromptKind, KindTotals> = {
    first: NO_KIND_TOTALS,
    followUp: NO_KIND_TOTALS,
  }
  const promptRows: Array<PromptRow> = []
  for (const row of rows) {
    const ms = Math.round(row.activeMs)
    addClass("prompt", distOf(ms, source))
    const known = promptTotals[row.kind]
    promptTotals[row.kind] = {
      count: known.count + 1,
      usage: addUsage(known.usage, row.usage),
      ms: known.ms + ms,
      toolCalls: known.toolCalls + row.toolCalls,
      steering: known.steering + row.steering,
      autonomousTurns: known.autonomousTurns + row.autonomousTurns,
    }
    const hit = cacheHit(row.usage)
    histograms = {
      promptTokens: observe(histograms.promptTokens, usageTokens(row.usage)),
      promptCostMicros:
        row.usage.calls > 0 && row.usage.unpricedCalls === 0 && row.usage.partialCalls === 0
          ? observe(histograms.promptCostMicros, row.usage.costMicros)
          : histograms.promptCostMicros,
      promptMs: observe(histograms.promptMs, ms),
      promptToolCalls: observe(histograms.promptToolCalls, row.toolCalls),
      promptAutonomousTurns: observe(histograms.promptAutonomousTurns, row.autonomousTurns),
      promptCacheHit:
        hit === undefined ? histograms.promptCacheHit : observe(histograms.promptCacheHit, hit),
    }
    if (promptRows.length < MAX_PROMPT_ROWS)
      promptRows.push({
        at: row.at,
        kind: row.kind,
        ms,
        steering: row.steering,
        autonomousTurns: row.autonomousTurns,
        calls: row.usage.calls,
        toolCalls: row.toolCalls,
        tokens: {
          uncachedInput: row.usage.uncachedInput,
          cacheRead: row.usage.cacheRead,
          cacheWrite: row.usage.cacheWrite,
          output: row.usage.output,
        },
        costMicros: row.usage.costMicros,
      })
  }

  const startedAt = events[0]?.event.at ?? input.collectedAt
  const lastAt = events.at(-1)?.event.at ?? input.collectedAt
  const finalAt = Date.parse(lastAt) + FINAL_AFTER_MS
  const counts: Counts = { toolCalls, toolErrors, compactions, interrupts, hookRuns }
  const agentTotals: Agents = { ...agents, unfinished: openAgents.size, byType }
  const latencyOut: Latency = latency
  const host = input.versions.host
  return {
    schema: SCHEMA_VERSION,
    key: sessionKey(input.harness, input.hostSessionId),
    machine: input.machine,
    harness: input.harness,
    environment: input.environment,
    os: input.os,
    versions: {
      holyagent: input.versions.holyagent,
      ...(host !== undefined && isVersion(host) ? { host } : {}),
    },
    startedAt,
    lastAt,
    collectedAt: input.collectedAt,
    state: Date.parse(input.collectedAt) >= finalAt ? "final" : "open",
    prices: { retrieved: newestRetrieved },
    prompts,
    promptTotals,
    usage,
    mainUsage,
    agentUsage,
    models,
    byDay,
    promptRows,
    promptRowsDropped: rows.length - promptRows.length,
    latency: latencyOut,
    counts,
    agents: agentTotals,
    histograms,
  } satisfies Session
}
