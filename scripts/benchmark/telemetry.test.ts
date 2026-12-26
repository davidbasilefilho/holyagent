import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import type { ReportRecord } from "../../packages/runtime/src/telemetry/report.ts"
import {
  decodeRoundTelemetry,
  decodeRunTelemetry,
  encodeRoundTelemetry,
  encodeRunTelemetry,
} from "./schema.ts"
import {
  aggregateRuns,
  attribute,
  BASELINE_REASON,
  buildRunTelemetry,
  summarizeRecords,
} from "./telemetry.ts"
import { aMetrics } from "./testing.ts"

const START = Date.parse("2026-12-14T10:00:00Z")

const record = (
  offsetMs: number,
  command: string,
  ms: number,
  exit = 0,
  error?: string,
): ReportRecord => ({
  at: new Date(START + offsetMs).toISOString(),
  command,
  ms,
  exit,
  version: "0.5.0",
  ...(error === undefined ? {} : { error }),
})

const slice = (messages: number) => ({
  tokens: { input: messages, output: 0, cacheCreation: 0, cacheRead: 0 },
  messages,
  subagentsSpawned: 0,
  denials: 0,
  idleGaps: 0,
  idleMs: 0,
})

const phases = [
  { vision: null, startMs: 0, endMs: 1000, stream: slice(1) },
  { vision: 1, startMs: 1000, endMs: 3000, stream: slice(2) },
  { vision: 2, startMs: 3000, endMs: 6000, stream: slice(3) },
]

const records = [
  record(100, "hook session-start", 20),
  record(1500, "hook pre-tool-use", 10),
  record(1600, "hook pre-tool-use", 30),
  record(2000, "intent show", 100, 2, "InvalidDraft"),
  record(3000, "hook pre-tool-use", 50, 1),
  record(5000, "assignment show", 70, 2),
  record(9000, "hook stop-reminder", 5),
]

describe("the summary of records", () => {
  test("counts and times each command and hook, and counts failures by error tag", () => {
    const summary = summarizeRecords(records)
    expect(summary.records).toBe(7)
    expect(summary.total).toEqual({ count: 7, failures: 3, totalMs: 285, p50Ms: 30, p95Ms: 100 })
    expect(summary.hooks["hook pre-tool-use"]).toEqual({
      count: 3,
      failures: 1,
      totalMs: 90,
      p50Ms: 30,
      p95Ms: 50,
    })
    expect(Object.keys(summary.hooks)).toEqual([
      "hook pre-tool-use",
      "hook session-start",
      "hook stop-reminder",
    ])
    expect(Object.keys(summary.commands)).toEqual(["assignment show", "intent show"])
    // A failure with no tagged error is `none`.
    expect(summary.failuresByError).toEqual({ InvalidDraft: 1, none: 2 })
  })

  test("is the same whatever the order of the records, and empty for none", () => {
    expect(summarizeRecords(records.toReversed())).toEqual(summarizeRecords(records))
    expect(summarizeRecords([])).toEqual({
      records: 0,
      total: { count: 0, failures: 0, totalMs: 0, p50Ms: 0, p95Ms: 0 },
      commands: {},
      hooks: {},
      failuresByError: {},
    })
  })
})

describe("records attributed to iterations", () => {
  test("each falls in the stretch it was written in; the first takes what is before the second", () => {
    const split = attribute(records, START, phases)
    expect(split.map((rows) => rows.map(({ command }) => command))).toEqual([
      ["hook session-start"],
      ["hook pre-tool-use", "hook pre-tool-use", "intent show"],
      ["hook pre-tool-use", "assignment show", "hook stop-reminder"],
    ])
    expect(split.flat()).toHaveLength(records.length)
  })

  test("a record from before the session still counts for the first stretch", () => {
    expect(attribute([record(-5000, "x", 1)], START, phases)[0]).toHaveLength(1)
  })
})

describe("the telemetry of a run", () => {
  const input = {
    runId: "holyagent-web-r1",
    condition: "holyagent" as const,
    build: {
      version: "0.5.1",
      commit: "a".repeat(40),
      ref: "dev",
      channel: "release" as const,
      source: "packages/integrations/claude/dist/holyagent",
      pluginHash: "b".repeat(64),
    },
    startedAtMs: START,
    metrics: aMetrics(),
    phases,
    records,
  }

  test("splits the HolyAgent records and the stream the same way, and the iterations add up", () => {
    const telemetry = buildRunTelemetry(input)
    expect(telemetry.sessionStartedAt).toBe("2026-12-14T10:00:00.000Z")
    expect(telemetry.holyagent).toMatchObject({ status: "recorded", records: 7 })
    expect(telemetry.iterations.map(({ vision }) => vision)).toEqual([null, 1, 2])
    expect(telemetry.iterations.map(({ holyagent }) => holyagent?.records)).toEqual([1, 3, 3])
    expect(telemetry.iterations.reduce((sum, { stream }) => sum + stream.messages, 0)).toBe(6)
    expect(telemetry.stream).toMatchObject({ turns: 30, costUsd: 3.2, permissionDenials: 0 })
  })

  test("a baseline run keeps the stream part only, ignores any record and says why", () => {
    const telemetry = buildRunTelemetry({
      ...input,
      runId: "baseline-web-r1",
      condition: "baseline",
      build: undefined,
    })
    expect(telemetry.build).toBeNull()
    expect(telemetry.holyagent).toEqual({ status: "none", reason: BASELINE_REASON })
    expect(telemetry.iterations.every(({ holyagent }) => holyagent === null)).toBe(true)
    expect(telemetry.iterations).toHaveLength(3)
  })

  test("is decoded again by the schema the site reads, and an extra field is refused", async () => {
    const telemetry = buildRunTelemetry(input)
    const text = await Effect.runPromise(encodeRunTelemetry(telemetry))
    expect(await Effect.runPromise(decodeRunTelemetry("t", text))).toEqual(telemetry)
    const extra = JSON.stringify({ ...JSON.parse(text), prompt: "text" })
    expect((await Effect.runPromise(Effect.flip(decodeRunTelemetry("t", extra))))._tag).toBe(
      "RecordInvalid",
    )
    const nested = JSON.parse(text) as { holyagent: Record<string, unknown> }
    nested.holyagent["path"] = "/home/x"
    expect(
      (await Effect.runPromise(Effect.flip(decodeRunTelemetry("t", JSON.stringify(nested)))))._tag,
    ).toBe("RecordInvalid")
  })
})

describe("the aggregate of runs", () => {
  const holyagent = (tokens: number, offset = 0) => {
    const rows = records.map((row) => ({
      ...row,
      at: new Date(Date.parse(row.at) + offset).toISOString(),
    }))
    return {
      telemetry: buildRunTelemetry({
        runId: "holyagent-web-r1",
        condition: "holyagent",
        build: undefined,
        startedAtMs: START + offset,
        metrics: aMetrics({ turns: tokens, costUsd: 1.5 }),
        phases,
        records: rows,
      }),
      records: rows,
    }
  }
  const baseline = {
    telemetry: buildRunTelemetry({
      runId: "baseline-web-r1",
      condition: "baseline",
      build: undefined,
      startedAtMs: START,
      metrics: aMetrics({ turns: 50, costUsd: 2 }),
      phases,
      records: [],
    }),
    records: [],
  }

  test("sums the streams and takes the percentiles over all records of the runs together", () => {
    const aggregate = aggregateRuns([holyagent(10), holyagent(20, 60_000)])
    expect(aggregate).toMatchObject({
      runs: 2,
      withTelemetry: 2,
      missing: 0,
      recordedRuns: 2,
      stream: { turns: 30, costUsd: 3 },
      holyagent: { records: 14, total: { failures: 6, p50Ms: 30, p95Ms: 100 } },
    })
    expect(aggregate.holyagent.hooks["hook pre-tool-use"]?.count).toBe(6)
    expect(aggregate.iterations.map(({ vision, runs }) => ({ vision, runs }))).toEqual([
      { vision: null, runs: 2 },
      { vision: 1, runs: 2 },
      { vision: 2, runs: 2 },
    ])
    // The iterations of the runs add up to the runs'.
    expect(
      aggregate.iterations.reduce((sum, { holyagent: rows }) => sum + (rows?.records ?? 0), 0),
    ).toBe(14)
    expect(aggregate.iterations[1]?.stream.messages).toBe(4)
  })

  test("a run's wall time, active time, wait and calls are carried and summed over the runs", () => {
    const measured = (wallMs: number) => ({
      ...holyagent(10),
      telemetry: buildRunTelemetry({
        runId: "holyagent-web-r1",
        condition: "holyagent",
        build: undefined,
        startedAtMs: START,
        metrics: aMetrics({
          wallMs,
          rootActiveMs: wallMs / 4,
          waitMs: (wallMs * 3) / 4,
          calls: { root: 3, subagent: 20 },
        }),
        phases,
        records,
      }),
    })
    expect(measured(4000).telemetry.stream).toMatchObject({
      wallMs: 4000,
      rootActiveMs: 1000,
      waitMs: 3000,
      calls: { root: 3, subagent: 20 },
    })
    expect(aggregateRuns([measured(4000), measured(8000)]).stream).toMatchObject({
      wallMs: 12_000,
      rootActiveMs: 3000,
      waitMs: 9000,
      calls: { root: 6, subagent: 40 },
    })
  })

  test("a baseline adds its stream and no HolyAgent iteration; a run with no telemetry is missing", () => {
    const aggregate = aggregateRuns([baseline, { telemetry: undefined, records: [] }])
    expect(aggregate).toMatchObject({
      runs: 2,
      withTelemetry: 1,
      missing: 1,
      recordedRuns: 0,
      stream: { turns: 50, costUsd: 2 },
      holyagent: { records: 0 },
    })
    expect(aggregate.iterations.every(({ holyagent: rows }) => rows === null)).toBe(true)
  })

  test("no cost is summed when a session reported none, and an empty set has none", () => {
    const unpriced = {
      ...baseline,
      telemetry: { ...baseline.telemetry, stream: { ...baseline.telemetry.stream, costUsd: null } },
    }
    expect(aggregateRuns([baseline, unpriced]).stream.costUsd).toBeNull()
    expect(aggregateRuns([]).stream.costUsd).toBeNull()
  })

  test("a round's summary is decoded by the schema, and an extra field is refused", async () => {
    const summary = {
      schemaVersion: 1 as const,
      round: "r1",
      runs: [
        {
          runId: "holyagent-web-r1",
          condition: "holyagent" as const,
          category: "web" as const,
          repeat: 1,
          status: "recorded" as const,
          build: null,
        },
      ],
      categories: [
        {
          category: "web" as const,
          condition: "holyagent" as const,
          ...aggregateRuns([holyagent(10)]),
        },
      ],
      conditions: [{ condition: "holyagent" as const, ...aggregateRuns([holyagent(10)]) }],
      total: aggregateRuns([holyagent(10)]),
    }
    const text = await Effect.runPromise(encodeRoundTelemetry(summary))
    expect(await Effect.runPromise(decodeRoundTelemetry("t", text))).toEqual(summary)
    const extra = JSON.stringify({ ...JSON.parse(text), note: "x" })
    expect((await Effect.runPromise(Effect.flip(decodeRoundTelemetry("t", extra))))._tag).toBe(
      "RecordInvalid",
    )
  })
})
