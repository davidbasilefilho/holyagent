import { Data, Effect, Schema } from "effect"

import {
  addHistograms,
  addOptionalDists,
  type Dist,
  type Histogram,
  type Scale,
  Count,
} from "./histogram.ts"
import {
  addDays,
  addKindTotals,
  addUsage,
  Agents,
  type Agents as AgentsType,
  Counts,
  type Counts as CountsType,
  Day,
  DayTotals,
  emptyHistograms,
  Environment,
  Harness,
  Histograms,
  type Histograms as HistogramsType,
  invalidRecord,
  IsoTime,
  KindTotals,
  type KindTotals as KindTotalsType,
  Latency,
  type Latency as LatencyType,
  MACHINE_ID,
  ModelId,
  NO_DAY,
  NO_KIND_TOTALS,
  NO_USAGE,
  type PromptKind,
  SCHEMA_VERSION,
  type Session,
  SESSION_KEY,
  SessionState,
  sortedKeys,
  type TelemetryRecordInvalid,
  TOKEN_TYPES,
  type TokenType,
  Usage,
  type Usage as UsageType,
  usageTokens,
} from "./session.ts"

/** The days a summary keeps one by one; older days fold into `before`. */
export const SUMMARY_DAYS = 90

/** Two summaries that both count a session, which an exact merge cannot add twice. */
export class OverlappingSessions extends Data.TaggedError("OverlappingSessions")<{
  readonly keys: ReadonlyArray<string>
}> {
  /** The description shown to the user. */
  override get message() {
    return `Telemetry summaries both count ${this.keys.length} session(s); rebuild one without them before merging`
  }
}

/**
 * One session a summary counts: enough to choose between two copies of the same session that two
 * machines hold (the later `lastAt`, then more calls, then `final` over `open`), and nothing else.
 */
export const SessionEntry = Schema.Struct({
  key: Schema.String.check(Schema.isPattern(SESSION_KEY)),
  machine: Schema.String.check(Schema.isPattern(MACHINE_ID)),
  harness: Harness,
  lastAt: IsoTime,
  state: SessionState,
  calls: Count,
})
/** A {@link SessionEntry}. */
export type SessionEntry = typeof SessionEntry.Type

/** The totals of one harness inside a summary. */
export const HarnessTotals = Schema.Struct({
  sessions: Count,
  prompts: Count,
  steering: Count,
  usage: Usage,
})
/** A {@link HarnessTotals}. */
export type HarnessTotals = typeof HarnessTotals.Type

const SummaryFields = Schema.Struct({
  schema: Schema.Literal(SCHEMA_VERSION),
  scope: Schema.Literals(["machine", "all"]),
  machines: Schema.Array(Schema.String.check(Schema.isPattern(MACHINE_ID))),
  period: Schema.NullOr(Schema.Struct({ from: IsoTime, to: IsoTime })),
  sessions: Schema.Struct({
    all: Count,
    open: Count,
    byHarness: Schema.Record(Harness, Schema.optionalKey(Count)),
    byEnvironment: Schema.Record(Environment, Schema.optionalKey(Count)),
  }),
  prompts: Schema.Struct({
    first: KindTotals,
    followUp: KindTotals,
    steering: Count,
    autonomousTurns: Count,
  }),
  usage: Usage,
  byHarness: Schema.Record(Harness, Schema.optionalKey(HarnessTotals)),
  byModel: Schema.Record(ModelId, Usage),
  byDay: Schema.Record(Day, DayTotals),
  before: DayTotals,
  latency: Latency,
  agents: Agents,
  counts: Counts,
  histograms: Histograms,
  keys: Schema.Array(SessionEntry),
})

/**
 * The aggregate of a set of sessions: a machine's (`<id>/summary.json`) or every machine's
 * (`summary.json`). Every field is a sum, a maximum or a sorted union, so summaries of disjoint
 * sessions merge by adding in any order and give the same bytes as the summary of all of them.
 * `keys` lists the sessions counted, so a session two machines hold is counted once.
 */
export const Summary = SummaryFields.check(
  Schema.makeFilter(
    (summary) =>
      summary.sessions.all === summary.keys.length ||
      "sessions.all counts the sessions listed in keys",
  ),
)
/** A {@link Summary}. */
export type Summary = typeof Summary.Type

// --- Building blocks ----------------------------------------------------------------------------

const addPartial = <K extends string, V>(
  a: Partial<Record<K, V>>,
  b: Partial<Record<K, V>>,
  add: (x: V, y: V) => V,
): Partial<Record<K, V>> => {
  const out: Partial<Record<K, V>> = { ...a }
  for (const key of Object.keys(b) as Array<K>) {
    const right = b[key]
    if (right === undefined) continue
    const left = Object.hasOwn(out, key) ? out[key] : undefined
    out[key] = left === undefined ? right : add(left, right)
  }
  return out
}

const plus = (x: number, y: number): number => x + y

const addLatency = (a: LatencyType, b: LatencyType): LatencyType => {
  const out: {
    -readonly [K in keyof LatencyType]: LatencyType[K]
  } = {
    toolByKind: addPartial(
      a.toolByKind,
      b.toolByKind,
      (x: Dist, y: Dist) => addOptionalDists(x, y) as Dist,
    ),
    hookByEvent: addPartial(
      a.hookByEvent,
      b.hookByEvent,
      (x: Dist, y: Dist) => addOptionalDists(x, y) as Dist,
    ),
  }
  for (const name of ["prompt", "tool", "hook", "agent", "firstToken"] as const) {
    const dist = addOptionalDists(a[name], b[name])
    if (dist !== undefined) out[name] = dist
  }
  return out
}

const addCounts = (a: CountsType, b: CountsType): CountsType => ({
  toolCalls: addPartial(a.toolCalls, b.toolCalls, plus),
  toolErrors: addPartial(a.toolErrors, b.toolErrors, plus),
  compactions: a.compactions + b.compactions,
  interrupts: a.interrupts + b.interrupts,
  hookRuns: addPartial(a.hookRuns, b.hookRuns, plus),
})

const addAgents = (a: AgentsType, b: AgentsType): AgentsType => ({
  spawned: a.spawned + b.spawned,
  completed: a.completed + b.completed,
  failed: a.failed + b.failed,
  stopped: a.stopped + b.stopped,
  unfinished: a.unfinished + b.unfinished,
  byType: addPartial(a.byType, b.byType, plus) as Record<string, number>,
})

const addHistogramSet = (a: HistogramsType, b: HistogramsType): HistogramsType => {
  const add = <S extends Scale>(x: Histogram<S>, y: Histogram<S>) => addHistograms(x, y)
  return {
    promptTokens: add(a.promptTokens, b.promptTokens),
    promptCostMicros: add(a.promptCostMicros, b.promptCostMicros),
    promptMs: add(a.promptMs, b.promptMs),
    promptToolCalls: add(a.promptToolCalls, b.promptToolCalls),
    promptAutonomousTurns: add(a.promptAutonomousTurns, b.promptAutonomousTurns),
    promptCacheHit: add(a.promptCacheHit, b.promptCacheHit),
  } as HistogramsType
}

const addHarness = (a: HarnessTotals, b: HarnessTotals): HarnessTotals => ({
  sessions: a.sessions + b.sessions,
  prompts: a.prompts + b.prompts,
  steering: a.steering + b.steering,
  usage: addUsage(a.usage, b.usage),
})

const DAY_MS = 86_400_000

/** The days of a map kept one by one: the newest {@link SUMMARY_DAYS}; older ones fold. */
const foldDays = (
  byDay: Readonly<Record<string, DayTotals>>,
  before: DayTotals,
): { byDay: Record<string, DayTotals>; before: DayTotals } => {
  const days = Object.keys(byDay).toSorted()
  const newest = days.at(-1)
  if (newest === undefined) return { byDay: {}, before }
  const cut = new Date(Date.parse(`${newest}T00:00:00.000Z`) - (SUMMARY_DAYS - 1) * DAY_MS)
    .toISOString()
    .slice(0, 10)
  const kept: Record<string, DayTotals> = {}
  let folded = before
  for (const day of days) {
    const totals = byDay[day] ?? NO_DAY
    if (day >= cut) kept[day] = totals
    else folded = addDays(folded, totals)
  }
  return { byDay: kept, before: folded }
}

const compareEntryKey = (a: SessionEntry, b: SessionEntry): number =>
  a.key < b.key
    ? -1
    : a.key > b.key
      ? 1
      : a.machine < b.machine
        ? -1
        : a.machine > b.machine
          ? 1
          : 0

/**
 * Which of two copies of one session counts: the greater `lastAt`, then more calls, then `final`
 * over `open`, then the greater machine id so the choice never depends on order. Positive when `a`
 * wins.
 */
export const compareCopies = (
  a: Pick<SessionEntry, "lastAt" | "calls" | "state" | "machine">,
  b: Pick<SessionEntry, "lastAt" | "calls" | "state" | "machine">,
): number => {
  if (a.lastAt !== b.lastAt) return a.lastAt > b.lastAt ? 1 : -1
  if (a.calls !== b.calls) return a.calls - b.calls
  if (a.state !== b.state) return a.state === "final" ? 1 : -1
  return a.machine === b.machine ? 0 : a.machine > b.machine ? 1 : -1
}

const entryOf = (session: Session): SessionEntry => ({
  key: session.key,
  machine: session.machine,
  harness: session.harness,
  lastAt: session.lastAt,
  state: session.state,
  calls: session.usage.calls,
})

/** The summary of no session, of `scope` and covering `machines`. */
export const emptySummary = (
  scope: Summary["scope"],
  machines: ReadonlyArray<string> = [],
): Summary => ({
  schema: SCHEMA_VERSION,
  scope,
  machines: [...new Set(machines)].toSorted(),
  period: null,
  sessions: { all: 0, open: 0, byHarness: {}, byEnvironment: {} },
  prompts: { first: NO_KIND_TOTALS, followUp: NO_KIND_TOTALS, steering: 0, autonomousTurns: 0 },
  usage: NO_USAGE,
  byHarness: {},
  byModel: {},
  byDay: {},
  before: NO_DAY,
  latency: { toolByKind: {}, hookByEvent: {} },
  agents: { spawned: 0, completed: 0, failed: 0, stopped: 0, unfinished: 0, byType: {} },
  counts: { toolCalls: {}, toolErrors: {}, compactions: 0, interrupts: 0, hookRuns: {} },
  histograms: emptyHistograms(),
  keys: [],
})

/** The summary of one session, of `machine` scope: the session file is its own aggregate. */
export const summaryOfSession = (session: Session): Summary => {
  const prompts = session.prompts.first + session.prompts.followUp
  const days = foldDays(session.byDay, NO_DAY)
  return {
    schema: SCHEMA_VERSION,
    scope: "machine",
    machines: [session.machine],
    period: { from: session.startedAt, to: session.lastAt },
    sessions: {
      all: 1,
      open: session.state === "open" ? 1 : 0,
      byHarness: { [session.harness]: 1 },
      byEnvironment: { [session.environment]: 1 },
    },
    prompts: {
      first: session.promptTotals.first,
      followUp: session.promptTotals.followUp,
      steering: session.prompts.steering,
      autonomousTurns: session.prompts.autonomousTurns,
    },
    usage: session.usage,
    byHarness: {
      [session.harness]: {
        sessions: 1,
        prompts,
        steering: session.prompts.steering,
        usage: session.usage,
      },
    },
    byModel: session.models,
    byDay: days.byDay,
    before: days.before,
    latency: session.latency,
    agents: session.agents,
    counts: session.counts,
    histograms: session.histograms,
    keys: [entryOf(session)],
  }
}

/**
 * Two summaries added with no check of their sessions: every sum added, maxima kept, machines,
 * models and session entries united in order, days folded to {@link SUMMARY_DAYS}. The scope stays
 * `machine` only when both cover the same one machine. Use {@link merge}, which refuses summaries
 * that count the same session.
 */
export const addSummaries = (a: Summary, b: Summary): Summary => {
  const machines = [...new Set([...a.machines, ...b.machines])].toSorted()
  const days = foldDays(
    addPartial(a.byDay, b.byDay, addDays) as Record<string, DayTotals>,
    addDays(a.before, b.before),
  )
  const period =
    a.period === null
      ? b.period
      : b.period === null
        ? a.period
        : {
            from: a.period.from < b.period.from ? a.period.from : b.period.from,
            to: a.period.to > b.period.to ? a.period.to : b.period.to,
          }
  return {
    schema: SCHEMA_VERSION,
    scope:
      a.scope === "machine" && b.scope === "machine" && machines.length <= 1 ? "machine" : "all",
    machines,
    period,
    sessions: {
      all: a.sessions.all + b.sessions.all,
      open: a.sessions.open + b.sessions.open,
      byHarness: addPartial(a.sessions.byHarness, b.sessions.byHarness, plus),
      byEnvironment: addPartial(a.sessions.byEnvironment, b.sessions.byEnvironment, plus),
    },
    prompts: {
      first: addKindTotals(a.prompts.first, b.prompts.first),
      followUp: addKindTotals(a.prompts.followUp, b.prompts.followUp),
      steering: a.prompts.steering + b.prompts.steering,
      autonomousTurns: a.prompts.autonomousTurns + b.prompts.autonomousTurns,
    },
    usage: addUsage(a.usage, b.usage),
    byHarness: addPartial(a.byHarness, b.byHarness, addHarness),
    byModel: addPartial(a.byModel, b.byModel, addUsage) as Record<string, UsageType>,
    byDay: days.byDay,
    before: days.before,
    latency: addLatency(a.latency, b.latency),
    agents: addAgents(a.agents, b.agents),
    counts: addCounts(a.counts, b.counts),
    histograms: addHistogramSet(a.histograms, b.histograms),
    keys: [...a.keys, ...b.keys].toSorted(compareEntryKey),
  }
}

/**
 * Any number of summaries added up. They are added in halves, because each addition copies the keys
 * of both sides, and adding one by one would copy the first ones again for every other.
 */
const addAll = (summaries: ReadonlyArray<Summary>, none: Summary): Summary => {
  if (summaries.length <= 1) return summaries[0] ?? none
  const middle = Math.ceil(summaries.length / 2)
  return addSummaries(
    addAll(summaries.slice(0, middle), none),
    addAll(summaries.slice(middle), none),
  )
}

/** The session keys two summaries both count, sorted. */
export const sharedKeys = (a: Summary, b: Summary): ReadonlyArray<string> => {
  const left = new Set(a.keys.map((entry) => entry.key))
  return [...new Set(b.keys.map((entry) => entry.key).filter((key) => left.has(key)))].toSorted()
}

/**
 * Two summaries of disjoint sessions merged exactly, so `merge(A, B)` is the summary of all their
 * sessions. Fails with {@link OverlappingSessions} when both count a session: a sum cannot drop one
 * copy, so the caller rebuilds the losing side without it (see {@link mergeAll}).
 */
export const merge = (a: Summary, b: Summary): Effect.Effect<Summary, OverlappingSessions> => {
  const keys = sharedKeys(a, b)
  return keys.length > 0
    ? Effect.fail(new OverlappingSessions({ keys }))
    : Effect.succeed(addSummaries(a, b))
}

/**
 * The sessions each summary must leave out so that every session counts once: for a key that
 * several summaries list, every copy but the winner of {@link compareCopies}. Keyed by machine id.
 */
export const losingCopies = (
  summaries: ReadonlyArray<Summary>,
): ReadonlyMap<string, ReadonlySet<string>> => {
  const best = new Map<string, SessionEntry>()
  for (const entry of summaries.flatMap((summary) => summary.keys)) {
    const known = best.get(entry.key)
    if (known === undefined || compareCopies(entry, known) > 0) best.set(entry.key, entry)
  }
  const losers = new Map<string, Set<string>>()
  for (const entry of summaries.flatMap((summary) => summary.keys)) {
    const winner = best.get(entry.key)
    if (winner === undefined || winner.machine === entry.machine) continue
    const keys = losers.get(entry.machine) ?? new Set<string>()
    keys.add(entry.key)
    losers.set(entry.machine, keys)
  }
  return losers
}

/**
 * The summary of every machine from the machines' own summaries, each session counted once. A
 * machine that holds a losing copy of a session another machine also holds (a cloud session resumed
 * in a second container) is rebuilt by `rebuild` from its session files without those keys; every
 * other machine's summary is used as it is, so only such machines are read again.
 */
export const mergeAll = <E>(
  summaries: ReadonlyArray<Summary>,
  rebuild: (machine: string, without: ReadonlySet<string>) => Effect.Effect<Summary, E>,
): Effect.Effect<Summary, E | OverlappingSessions> => {
  const losers = losingCopies(summaries)
  return Effect.forEach(summaries, (summary) => {
    const machine = summary.machines.length === 1 ? summary.machines[0] : undefined
    const without = machine === undefined ? undefined : losers.get(machine)
    return machine === undefined || without === undefined
      ? Effect.succeed(summary)
      : rebuild(machine, without)
  }).pipe(
    Effect.flatMap((parts) => {
      const seen = new Set<string>()
      const twice = parts
        .flatMap((part) => part.keys.map(({ key }) => key))
        .filter((key) => seen.has(key) || !seen.add(key))
      return twice.length > 0
        ? Effect.fail(new OverlappingSessions({ keys: [...new Set(twice)].toSorted() }))
        : Effect.succeed(addAll(parts, emptySummary("all")))
    }),
    Effect.map((total) => ({ ...total, scope: "all" as const })),
  )
}

/** The copies of a set of sessions that count: one per key, the winner of {@link compareCopies}. */
export const dedupeSessions = (sessions: ReadonlyArray<Session>): ReadonlyArray<Session> => {
  const best = new Map<string, Session>()
  for (const session of sessions) {
    const known = best.get(session.key)
    if (known === undefined || compareCopies(entryOf(session), entryOf(known)) > 0)
      best.set(session.key, session)
  }
  return [...best.values()]
}

/**
 * The summary of a set of session files, each session counted once (the later copy wins, see
 * {@link compareCopies}). `machines` names what the summary covers when it has no session.
 */
export const aggregate = (
  sessions: ReadonlyArray<Session>,
  options: { readonly scope: Summary["scope"]; readonly machines?: ReadonlyArray<string> },
): Summary => {
  const none = emptySummary(options.scope, options.machines)
  const total = addSummaries(none, addAll(dedupeSessions(sessions).map(summaryOfSession), none))
  return { ...total, scope: options.scope }
}

// --- Derived figures ----------------------------------------------------------------------------

/** Means over the prompts of a kind, or of both: steering is never a prompt, so never a divisor. */
export interface PromptMeans {
  readonly count: number
  /** The mean tokens of each type per prompt. */
  readonly tokens: Readonly<Record<TokenType, number>>
  /** The mean of the four types together per prompt. */
  readonly total: number
  readonly costMicros: number
  readonly ms: number
  readonly toolCalls: number
  readonly steering: number
}

const meansOf = (totals: KindTotalsType): PromptMeans | null => {
  if (totals.count === 0) return null
  const per = (value: number) => value / totals.count
  return {
    count: totals.count,
    tokens: {
      uncachedInput: per(totals.usage.uncachedInput),
      cacheRead: per(totals.usage.cacheRead),
      cacheWrite: per(totals.usage.cacheWrite),
      output: per(totals.usage.output),
    },
    total: per(usageTokens(totals.usage)),
    costMicros: per(totals.usage.costMicros),
    ms: per(totals.ms),
    toolCalls: per(totals.toolCalls),
    steering: per(totals.steering),
  }
}

/**
 * The per-prompt means of a summary: of first prompts, of follow-ups and of all prompts. Each is
 * the sum over the prompts of that kind divided by their count; `null` when there is none.
 */
export const promptMeans = (
  summary: Pick<Summary, "prompts">,
): Readonly<Record<PromptKind | "all", PromptMeans | null>> => ({
  first: meansOf(summary.prompts.first),
  followUp: meansOf(summary.prompts.followUp),
  all: meansOf(addKindTotals(summary.prompts.first, summary.prompts.followUp)),
})

/** The share of each token type in a usage (0 to 1), or `null` when it has no token. */
export const tokenMix = (usage: UsageType): Readonly<Record<TokenType, number>> | null => {
  const total = usageTokens(usage)
  if (total === 0) return null
  return Object.fromEntries(TOKEN_TYPES.map((type) => [type, usage[type] / total])) as Record<
    TokenType,
    number
  >
}

// --- Encoding -----------------------------------------------------------------------------------

const PARSE = { onExcessProperty: "error", errors: "first" } as const

/** A summary as the text of `summary.json`: checked, keys sorted, indented, ending in a newline. */
export const encodeSummary = (summary: Summary): Effect.Effect<string, TelemetryRecordInvalid> =>
  Schema.encodeUnknownEffect(
    Summary,
    PARSE,
  )(summary).pipe(
    Effect.mapError(invalidRecord("summary")),
    Effect.map((encoded) => `${JSON.stringify(sortedKeys(encoded), null, 2)}\n`),
  )

/** The text of a `summary.json` decoded, refusing any key the schema does not name. */
export const decodeSummary = (text: string): Effect.Effect<Summary, TelemetryRecordInvalid> =>
  Schema.decodeUnknownEffect(
    Schema.fromJsonString(Summary),
    PARSE,
  )(text).pipe(Effect.mapError(invalidRecord("summary")))
