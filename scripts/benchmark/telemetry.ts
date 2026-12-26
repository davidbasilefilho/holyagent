import { rename } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { LOCAL_TELEMETRY_FOLDER } from "../../packages/runtime/src/telemetry/folder.ts"
import { loadRecords } from "../../packages/runtime/src/telemetry/load.ts"
import { percentile, type ReportRecord } from "../../packages/runtime/src/telemetry/report.ts"
import { BenchmarkFile, RecordInvalid } from "./errors.ts"
import type { Phase, SessionMetrics } from "./metrics.ts"
import type {
  Aggregate,
  BuildIdentity,
  Condition,
  DurationStats,
  Iteration,
  RecordSummary,
  RoundTelemetry,
  RunTelemetry,
  StreamSlice,
  StreamTotals,
} from "./schema.ts"
import { loadsHolyAgent } from "./schema.ts"
import {
  pathExists,
  listRuns,
  readRunTelemetry,
  removePath,
  TELEMETRY_DIR,
  writeRoundTelemetry,
} from "./store.ts"
import type { TypeId } from "./types/registry.ts"

/**
 * The folder, inside a HolyAgent run's workspace, that opts the run in to telemetry of its own: the
 * runtime records every hook and CLI run whose working directory is inside the workspace there (see
 * `localTelemetryFolder`), and never into the account's telemetry folders. The runner makes it
 * before the session and moves it to the run's {@link TELEMETRY_DIR} after.
 */
export const WORKSPACE_TELEMETRY = LOCAL_TELEMETRY_FOLDER

/** Why a baseline run has no HolyAgent telemetry, as its record says. */
export const BASELINE_REASON =
  "the baseline condition loads no HolyAgent, so it has no HolyAgent telemetry, only the stream's"

const round1 = (value: number) => Math.round(value * 10) / 10

const durationStats = (rows: ReadonlyArray<ReportRecord>): DurationStats => {
  const sorted = rows.map(({ ms }) => ms).toSorted((a, b) => a - b)
  return {
    count: sorted.length,
    failures: rows.filter(({ exit }) => exit !== 0).length,
    totalMs: round1(sorted.reduce((sum, ms) => sum + ms, 0)),
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
  }
}

const byName = (rows: ReadonlyArray<ReportRecord>) => {
  const groups = new Map<string, Array<ReportRecord>>()
  for (const row of rows) groups.set(row.command, [...(groups.get(row.command) ?? []), row])
  return Object.fromEntries(
    [...groups]
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([command, group]) => [command, durationStats(group)]),
  )
}

/**
 * The summary of HolyAgent run records: the counts and p50, p95 and total durations of every
 * command and hook (a hook is named `hook <event>`), and the failed runs by error tag. Pure: the
 * same records give the same summary whatever their order.
 */
export const summarizeRecords = (records: ReadonlyArray<ReportRecord>): RecordSummary => {
  const failures: Record<string, number> = {}
  for (const row of records)
    if (row.exit !== 0) failures[row.error ?? "none"] = (failures[row.error ?? "none"] ?? 0) + 1
  return {
    records: records.length,
    total: durationStats(records),
    commands: byName(records.filter(({ command }) => !command.startsWith("hook "))),
    hooks: byName(records.filter(({ command }) => command.startsWith("hook "))),
    failuresByError: Object.fromEntries(
      Object.entries(failures).toSorted(([a], [b]) => a.localeCompare(b)),
    ),
  }
}

/**
 * Splits records into the iterations a run's stretches define: a record belongs to the last stretch
 * that began at or before it (the first takes everything before the second), by the time the run
 * wrote it. `startedAtMs` is the session's start on the clock and each stretch's `startMs` is from
 * it. Gives one list of records for each stretch, in the same order.
 */
export const attribute = (
  records: ReadonlyArray<ReportRecord>,
  startedAtMs: number,
  stretches: ReadonlyArray<{ readonly startMs: number }>,
): Array<Array<ReportRecord>> => {
  const split: Array<Array<ReportRecord>> = stretches.map(() => [])
  for (const record of records) {
    const at = Date.parse(record.at)
    let index = 0
    for (let next = 1; next < stretches.length; next += 1)
      if (at >= startedAtMs + (stretches[next]?.startMs ?? Number.POSITIVE_INFINITY)) index = next
    split[index]?.push(record)
  }
  return split
}

/** The key and value as an object when the value is there, for a field an older record lacks. */
const present = <K extends string, V>(key: K, value: V | undefined) =>
  value === undefined ? {} : ({ [key]: value } as { readonly [P in K]: V })

const streamTotals = (metrics: SessionMetrics): StreamTotals => ({
  costUsd: metrics.costUsd,
  tokens: metrics.tokens,
  models: metrics.models,
  turns: metrics.turns,
  wakes: metrics.wakes,
  ...present("wallMs", metrics.wallMs),
  ...present("rootActiveMs", metrics.rootActiveMs),
  ...present("waitMs", metrics.waitMs),
  apiMs: metrics.apiMs,
  ...present("calls", metrics.calls),
  subagents: {
    spawned: metrics.subagents.spawned,
    completed: metrics.subagents.completed,
    failed: metrics.subagents.failed,
    stopped: metrics.subagents.stopped,
    unfinished: metrics.subagents.unfinished,
    ...present("resumed", metrics.subagents.resumed),
    ...present("resumeFailed", metrics.subagents.resumeFailed),
  },
  permissionDenials: metrics.permissionDenials.total,
  ...(metrics.idle === undefined
    ? {}
    : {
        idle: {
          gaps: metrics.idle.gaps,
          totalMs: metrics.idle.totalMs,
          longestMs: metrics.idle.longestMs,
        },
      }),
})

/** What a run's telemetry is built from. */
export interface RunTelemetryInput {
  readonly runId: string
  readonly condition: Condition
  /** The HolyAgent build the run loaded; undefined for the baseline. */
  readonly build: BuildIdentity | undefined
  /** The session's start on the clock, in epoch milliseconds. */
  readonly startedAtMs: number
  readonly metrics: SessionMetrics
  readonly phases: ReadonlyArray<Phase>
  /** The HolyAgent records the run made; ignored for the baseline. */
  readonly records: ReadonlyArray<ReportRecord>
}

/**
 * The telemetry of one run: the stream's totals beside the summary of its HolyAgent records, and
 * both split into the run's iterations. A baseline run has no HolyAgent records, which its record
 * says in place of a summary; its iterations carry the stream part only.
 */
export const buildRunTelemetry = (input: RunTelemetryInput): RunTelemetry => {
  const recorded = loadsHolyAgent(input.condition)
  const split = attribute(input.records, input.startedAtMs, input.phases)
  return {
    schemaVersion: 1,
    runId: input.runId,
    condition: input.condition,
    build: recorded ? (input.build ?? null) : null,
    sessionStartedAt: new Date(input.startedAtMs).toISOString(),
    stream: streamTotals(input.metrics),
    holyagent: recorded
      ? { status: "recorded", ...summarizeRecords(input.records) }
      : { status: "none", reason: BASELINE_REASON },
    iterations: input.phases.map((phase, index): Iteration => ({
      vision: phase.vision,
      startMs: phase.startMs,
      endMs: phase.endMs,
      stream: phase.stream,
      holyagent: recorded ? summarizeRecords(split[index] ?? []) : null,
    })),
  }
}

/**
 * Moves the telemetry folder a run's session wrote in its workspace into the run's own
 * {@link TELEMETRY_DIR}, so the records sit beside the run's other records and out of the
 * workspace, which the agent can change. False when the session left none.
 */
export const collectRecords = (runDirectory: string, workspace: string) =>
  Effect.gen(function* () {
    const from = join(workspace, WORKSPACE_TELEMETRY)
    if (!(yield* pathExists(from))) return false
    const to = join(runDirectory, TELEMETRY_DIR)
    yield* removePath(to)
    yield* Effect.tryPromise({
      try: () => rename(from, to),
      catch: (cause) => new BenchmarkFile({ path: from, cause }),
    })
    return true
  })

/**
 * The records of a run's {@link TELEMETRY_DIR}, read with the runtime's own reader; none when the
 * run has no such folder. Fails with {@link RecordInvalid} when a file cannot be read.
 */
export const readRunRecords = (runDirectory: string) =>
  loadRecords(join(runDirectory, TELEMETRY_DIR)).pipe(
    Effect.map(({ records }) => records),
    Effect.mapError(
      (error) =>
        new RecordInvalid({ path: join(runDirectory, TELEMETRY_DIR), detail: error.detail }),
    ),
  )

/** One run of a round, as its aggregate reads it. */
export interface RunForAggregate {
  readonly telemetry: RunTelemetry | undefined
  readonly records: ReadonlyArray<ReportRecord>
}

const sumSlices = (slices: ReadonlyArray<StreamSlice>): StreamSlice => ({
  tokens: {
    input: slices.reduce((sum, slice) => sum + slice.tokens.input, 0),
    output: slices.reduce((sum, slice) => sum + slice.tokens.output, 0),
    cacheCreation: slices.reduce((sum, slice) => sum + slice.tokens.cacheCreation, 0),
    cacheRead: slices.reduce((sum, slice) => sum + slice.tokens.cacheRead, 0),
  },
  messages: slices.reduce((sum, slice) => sum + slice.messages, 0),
  subagentsSpawned: slices.reduce((sum, slice) => sum + slice.subagentsSpawned, 0),
  denials: slices.reduce((sum, slice) => sum + slice.denials, 0),
  idleGaps: slices.reduce((sum, slice) => sum + slice.idleGaps, 0),
  idleMs: slices.reduce((sum, slice) => sum + slice.idleMs, 0),
})

/**
 * The numbers of a set of runs, derived from their telemetry and records alone. A run without a
 * `telemetry.json` is counted as missing and adds nothing: it is never estimated. The HolyAgent
 * summary is over the records of the runs that recorded, so its percentiles are those of all of
 * their records together, and each iteration is the same split over the runs (by the vision's
 * number, the stretch before the first first).
 */
export const aggregateRuns = (runs: ReadonlyArray<RunForAggregate>): Aggregate => {
  const present = runs.flatMap(({ telemetry, records }) =>
    telemetry === undefined ? [] : [{ telemetry, records }],
  )
  const recorded = present.filter(({ telemetry }) => telemetry.holyagent.status === "recorded")
  const costs = present.map(({ telemetry }) => telemetry.stream.costUsd)
  const visions = new Map<
    number | null,
    { slices: Array<StreamSlice>; records: Array<ReportRecord>; recorded: boolean; runs: number }
  >()
  for (const { telemetry, records } of present) {
    const split = attribute(records, Date.parse(telemetry.sessionStartedAt), telemetry.iterations)
    telemetry.iterations.forEach((iteration, index) => {
      const entry = visions.get(iteration.vision) ?? {
        slices: [],
        records: [],
        recorded: false,
        runs: 0,
      }
      entry.slices.push(iteration.stream)
      entry.runs += 1
      if (iteration.holyagent !== null) {
        entry.recorded = true
        entry.records.push(...(split[index] ?? []))
      }
      visions.set(iteration.vision, entry)
    })
  }
  const sum = (value: (telemetry: RunTelemetry) => number) =>
    present.reduce((total, { telemetry }) => total + value(telemetry), 0)
  return {
    runs: runs.length,
    withTelemetry: present.length,
    missing: runs.length - present.length,
    recordedRuns: recorded.length,
    stream: {
      costUsd:
        costs.some((cost) => cost === null) || present.length === 0
          ? null
          : Math.round(costs.reduce((total: number, cost) => total + (cost ?? 0), 0) * 1e6) / 1e6,
      tokens: {
        input: sum(({ stream }) => stream.tokens.input),
        output: sum(({ stream }) => stream.tokens.output),
        cacheCreation: sum(({ stream }) => stream.tokens.cacheCreation),
        cacheRead: sum(({ stream }) => stream.tokens.cacheRead),
      },
      turns: sum(({ stream }) => stream.turns),
      wakes: sum(({ stream }) => stream.wakes),
      subagentsSpawned: sum(({ stream }) => stream.subagents.spawned),
      permissionDenials: sum(({ stream }) => stream.permissionDenials),
      wallMs: sum(({ stream }) => stream.wallMs ?? 0),
      rootActiveMs: sum(({ stream }) => stream.rootActiveMs ?? 0),
      waitMs: sum(({ stream }) => stream.waitMs ?? 0),
      calls: {
        root: sum(({ stream }) => stream.calls?.root ?? 0),
        subagent: sum(({ stream }) => stream.calls?.subagent ?? 0),
      },
      idleMs: sum(({ stream }) => stream.idle?.totalMs ?? 0),
    },
    holyagent: summarizeRecords(recorded.flatMap(({ records }) => records)),
    iterations: [...visions]
      .toSorted(([a], [b]) => (a ?? 0) - (b ?? 0))
      .map(([vision, entry]) => ({
        vision,
        runs: entry.runs,
        stream: sumSlices(entry.slices),
        holyagent: entry.recorded ? summarizeRecords(entry.records) : null,
      })),
  }
}

/**
 * The telemetry of a round, derived from the runs' own records under `<out>/<round>/`: each run's
 * status and build, and the aggregates per category and condition, per condition and for the round.
 * A run with no `telemetry.json` (one recorded before telemetry existed, or a reused run of such a
 * round) is `missing`. Runs whose manifest does not decode are left out.
 */
export const roundTelemetry = (out: string, round: string) =>
  Effect.gen(function* () {
    const stored = (yield* listRuns(out)).filter((run) => run.round === round)
    const runs: Array<{
      readonly runId: string
      readonly condition: Condition
      readonly category: TypeId
      readonly repeat: number
      readonly status: "recorded" | "none" | "missing"
      readonly build: BuildIdentity | null
      readonly data: RunForAggregate
    }> = []
    for (const run of stored) {
      if ("_tag" in run.manifest) continue
      const telemetry = yield* readRunTelemetry(run.dir)
      const records =
        telemetry?.holyagent.status === "recorded" ? yield* readRunRecords(run.dir) : []
      runs.push({
        runId: run.manifest.runId,
        condition: run.manifest.condition,
        category: run.manifest.cell.type,
        repeat: run.manifest.cell.repeat,
        status: telemetry === undefined ? "missing" : telemetry.holyagent.status,
        build: telemetry?.build ?? null,
        data: { telemetry, records },
      })
    }
    runs.sort((a, b) => a.runId.localeCompare(b.runId))
    const of = (keep: (run: (typeof runs)[number]) => boolean) =>
      aggregateRuns(runs.filter(keep).map(({ data }) => data))
    const conditions = [...new Set(runs.map(({ condition }) => condition))].toSorted()
    const categories = [...new Set(runs.map(({ category }) => category))].toSorted()
    return {
      schemaVersion: 1,
      round,
      runs: runs.map(({ data: _data, ...run }) => run),
      categories: categories.flatMap((category) =>
        conditions
          .filter((condition) =>
            runs.some((run) => run.category === category && run.condition === condition),
          )
          .map((condition) => ({
            category,
            condition,
            ...of((run) => run.category === category && run.condition === condition),
          })),
      ),
      conditions: conditions.map((condition) => ({
        condition,
        ...of((run) => run.condition === condition),
      })),
      total: of(() => true),
    } satisfies RoundTelemetry
  })

/**
 * Derives the telemetry of a round and writes it as `telemetry-summary.json` in the round's folder.
 * Gives what it wrote, or undefined when the round has no runs.
 */
export const writeRound = (out: string, round: string) =>
  Effect.gen(function* () {
    const telemetry = yield* roundTelemetry(out, round)
    if (telemetry.runs.length === 0) return undefined
    yield* writeRoundTelemetry(join(out, round), telemetry)
    return telemetry
  })
