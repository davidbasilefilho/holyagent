import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import type { ReportRecord } from "../../packages/runtime/src/telemetry/report.ts"
import { decodeRunTelemetry, encodeRunTelemetry } from "./schema.ts"
import { BASELINE_REASON, buildRunTelemetry, summarizeRecords } from "./telemetry.ts"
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
