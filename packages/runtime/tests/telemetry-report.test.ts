import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { MAX_FILE_BYTES, MAX_LINE_CHARS, MAX_MACHINES } from "../src/telemetry/limits.ts"
import { loadRecords } from "../src/telemetry/load.ts"
import {
  decodeRecords,
  matchMachines,
  percentile,
  renderReportJson,
  renderReportText,
  type ReportRecord,
  telemetryReport,
} from "../src/telemetry/report.ts"

const run = (command: string, ms: number, over: Partial<ReportRecord> = {}): ReportRecord => ({
  at: "2026-03-01T10:00:00.000Z",
  command,
  ms,
  exit: 0,
  version: "0.4.0",
  ...over,
})

/** Twenty runs of `intent show` at 1..20 ms, then a version that is slower. */
const fixture: ReadonlyArray<ReportRecord> = [
  ...Array.from({ length: 20 }, (_, index) =>
    run("intent show", index + 1, {
      at: `2026-03-01T10:00:${String(index).padStart(2, "0")}.000Z`,
    }),
  ),
  run("intent show", 100, { version: "0.5.0", at: "2026-03-05T10:00:00.000Z" }),
  run("intent show", 200, { version: "0.5.0", at: "2026-03-05T10:00:01.000Z" }),
  run("hook session-start", 300, { exit: 0 }),
  run("hook session-start", 500, { exit: 2 }),
  run("hook session-start", 900, { exit: 2, version: "0.5.0", at: "2026-03-05T11:00:00.000Z" }),
  run("hook stop", 40),
  run("assignment close", 50, { exit: 1 }),
  run("assignment close", 60, { exit: 1, version: "0.5.0", at: "2026-03-05T12:00:00.000Z" }),
  run("status", 5, { exit: 127 }),
]

describe("telemetryReport", () => {
  test("percentiles are nearest-rank over the sorted durations", () => {
    const sorted = Array.from({ length: 20 }, (_, index) => index + 1)
    expect(percentile(sorted, 50)).toBe(10)
    expect(percentile(sorted, 95)).toBe(19)
    expect(percentile([7], 95)).toBe(7)
    expect(percentile([], 50)).toBe(0)
    expect(percentile([1, 2, 3, 4], 50)).toBe(2)
  })

  test("gives p50 and p95 per command, slowest first, and per hook apart from commands", () => {
    const report = telemetryReport(fixture)
    const show = report.commands.find(({ command }) => command === "intent show")
    // 22 runs: 1..20, 100, 200. Rank ceil(.5*22)=11 -> 11; rank ceil(.95*22)=21 -> 100.
    expect(show).toMatchObject({ count: 22, p50: 11, p95: 100, failures: 0 })
    expect(report.commands.map(({ command }) => command)).toEqual([
      "intent show",
      "assignment close",
      "status",
    ])
    expect(report.hooks.map(({ command }) => command)).toEqual(["hook session-start", "hook stop"])
    expect(report.hooks[0]).toMatchObject({ count: 3, p50: 500, p95: 900, failures: 2 })
  })

  test("lists lease run apart from the slowest commands, since its time is the wrapped command's", () => {
    const report = telemetryReport([
      ...fixture,
      run("lease run", 190_000),
      run("lease run", 650_000),
    ])
    expect(report.commands.map(({ command }) => command)).not.toContain("lease run")
    expect(report.commands[0]?.command).toBe("intent show")
    expect(report.wrapped.map(({ command }) => command)).toEqual(["lease run"])
    expect(report.wrapped[0]).toMatchObject({ count: 2, p95: 650_000 })
    const text = renderReportText(report)
    const commands = text.slice(text.indexOf("Slowest commands"), text.indexOf("Slowest hooks"))
    expect(commands).not.toContain("lease run")
    expect(text).toContain("the time is the wrapped command's")
    expect(text.slice(text.indexOf("the time is the wrapped command's"))).toContain("lease run")
    // Without one, no section is shown.
    expect(renderReportText(telemetryReport(fixture))).not.toContain("wrapped command")
  })

  test("limits the lists to the top entries", () => {
    const report = telemetryReport(fixture, { top: 1 })
    expect(report.commands).toHaveLength(1)
    expect(report.hooks).toHaveLength(1)
  })

  test("counts failures by non-zero exit code with the commands that failed", () => {
    const report = telemetryReport(fixture)
    expect(report.failures).toEqual([
      { exit: 1, count: 2, commands: ["assignment close"] },
      { exit: 2, count: 2, commands: ["hook session-start"] },
      { exit: 127, count: 1, commands: ["status"] },
    ])
    expect(telemetryReport([run("status", 3)]).failures).toEqual([])
  })

  test("compares versions overall and per command, oldest first by first record", () => {
    const report = telemetryReport(fixture)
    expect(report.versions.map(({ version }) => version)).toEqual(["0.4.0", "0.5.0"])
    expect(report.versions[0]).toMatchObject({ count: 25, failures: 3 })
    expect(report.versions[1]).toMatchObject({ count: 4, failures: 2, p50: 100, p95: 900 })
    const show = report.comparison.find(({ command }) => command === "intent show")
    expect(show?.versions).toEqual([
      { version: "0.4.0", count: 20, p50: 10, p95: 19 },
      { version: "0.5.0", count: 2, p50: 100, p95: 200 },
    ])
    expect(show?.p95Delta).toBe(181)
    // `status` ran in one version only, so it has no comparison.
    expect(report.comparison.map(({ command }) => command)).not.toContain("status")
    expect(report.comparison[0]?.command).toBe("hook session-start")
  })

  test("is independent of the order of the records", () => {
    expect(telemetryReport(fixture.toReversed())).toEqual(telemetryReport(fixture))
  })

  test("an empty set of records gives an empty report", () => {
    const report = telemetryReport([])
    expect(report).toMatchObject({
      runs: 0,
      first: undefined,
      last: undefined,
      commands: [],
      versions: [],
    })
    expect(renderReportText(report)).toBe("No telemetry runs recorded.")
  })
})

describe("decodeRecords", () => {
  test("keeps records with the needed fields, tolerates extra ones, and counts the unreadable lines", () => {
    const good = JSON.stringify({
      ...run("intent show", 12.5),
      harness: "claude",
      os: "linux",
      future: { field: 1 },
    })
    const { records, skipped } = decodeRecords([
      good,
      "",
      "not json",
      JSON.stringify({ at: "x", command: "c" }),
      JSON.stringify({ ...run("status", 1), ms: "slow" }),
      JSON.stringify({ ...run("status", 1), exit: 1.5 }),
    ])
    expect(records).toEqual([run("intent show", 12.5)])
    expect(skipped).toBe(4)
  })
})

describe("rendering", () => {
  test("text lists the slowest commands and hooks, the failures and the version comparison", () => {
    const text = renderReportText(telemetryReport(fixture))
    expect(text).toContain("29 runs from 2026-03-01T10:00:00.000Z to 2026-03-05T12:00:00.000Z")
    expect(text).toContain("Slowest commands (by p95):")
    expect(text).toMatch(/intent show\s+22\s+11ms\s+100ms\s+0/)
    expect(text).toMatch(/hook session-start\s+3\s+500ms\s+900ms\s+2/)
    expect(text).toContain("exit 2: 2 (hook session-start)")
    expect(text).toContain("intent show: 0.4.0 19ms -> 0.5.0 200ms (+181ms)")
  })

  test("text says so when nothing failed and notes the lines it could not read", () => {
    const text = renderReportText(telemetryReport([run("status", 2)], { skipped: 3 }))
    expect(text).toContain("Failures by exit code:\n  none")
    expect(text).toContain("3 lines could not be read")
  })

  test("JSON is the report itself", () => {
    const report = telemetryReport(fixture)
    expect(JSON.parse(renderReportJson(report))).toEqual(JSON.parse(JSON.stringify(report)))
    expect(JSON.parse(renderReportJson(report)).failures[0]).toEqual({
      exit: 1,
      count: 2,
      commands: ["assignment close"],
    })
  })
})

describe("a report over hostile or very large record files", () => {
  const line = (over: Record<string, unknown>) =>
    JSON.stringify({ ...run("status", 3), harness: "claude", os: "linux", ...over })

  test("a control-character, URL or key-shaped command or version and a non-ISO time never reach the output", () => {
    const hostile = [
      "status\u001b[31m\u0007",
      "https://evil.example/leak?token=abc",
      "sk-ant-api03-SECRET-TOKEN-SECRET-TOKEN",
      "x".repeat(101),
      "line\nbreak",
    ]
    const decoded = decodeRecords([
      ...hostile.map((command) => line({ command })),
      ...hostile.map((version) => line({ version })),
      line({ at: "March 1, 2026 10:00:00 UTC", command: "dated" }),
      line({ at: "2026-03-01T12:00:00+02:00", command: "offset" }),
      line({ at: "yesterday", command: "undated" }),
      line({ command: "hook session-start", version: "0.5.0-dev.20261207.abc1234" }),
    ])
    // The time that is no date is skipped; every other record counts.
    expect(decoded.skipped).toBe(1)
    expect(decoded.records).toHaveLength(hostile.length * 2 + 3)
    const made = telemetryReport(decoded.records, { skipped: decoded.skipped })
    const outputs = [renderReportText(made), renderReportJson(made)]
    for (const output of outputs) {
      for (const planted of [...hostile, "evil", "SECRET", "March 1", "yesterday", "+02:00"])
        expect(output).not.toContain(planted)
      // Nothing but printable text and the newlines of the layout.
      const controls = Array.from({ length: output.length }, (_, at) =>
        output.charCodeAt(at),
      ).filter((code) => (code < 32 && code !== 10) || code === 127)
      expect(controls).toEqual([])
      expect(output).toContain("unknown")
      expect(output).toContain("hook session-start")
      expect(output).toContain("0.5.0-dev.20261207.abc1234")
    }
    expect(made.first).toBe("2026-03-01T10:00:00.000Z")
    expect(decoded.records.find(({ command }) => command === "dated")?.at).toBe(
      "2026-03-01T10:00:00.000Z",
    )
    expect(decoded.records.find(({ command }) => command === "offset")?.at).toBe(
      "2026-03-01T10:00:00.000Z",
    )
  })

  test("finishes over many distinct commands and versions and does not throw", () => {
    const many = 70_000
    const records = [
      ...Array.from({ length: many }, (_, index) =>
        run(`cmd ${index}`, (index % 97) + 1, {
          version: `1.${index}`,
          at: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
        }),
      ),
      // One command in two versions, so the comparison has a row.
      run("shared", 10, { version: "1.0" }),
      run("shared", 90, { version: `1.${many - 1}` }),
    ]
    const started = performance.now()
    const made = telemetryReport(records, { top: 3 })
    const text = renderReportText(made)
    const json = renderReportJson(made)
    expect(made.runs).toBe(many + 2)
    expect(made.versions).toHaveLength(many)
    expect(made.commands).toHaveLength(3)
    expect(made.comparison.map(({ command }) => command)).toEqual(["shared"])
    expect(text.split("\n").length).toBeGreaterThan(many)
    expect(JSON.parse(json).runs).toBe(many + 2)
    // Quadratic work over this many commands takes minutes; the single pass takes well under this.
    expect(performance.now() - started).toBeLessThan(15_000)
  }, 30_000)
})

describe("loadRecords", () => {
  let folder: string
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "holyagent-telemetry-report-"))
  })
  afterEach(() => rm(folder, { recursive: true, force: true }))

  test("reads every day file below events and skips damaged lines", async () => {
    await mkdir(join(folder, "events"))
    await writeFile(
      join(folder, "events", "2026-03-01.jsonl"),
      `${JSON.stringify(run("status", 3))}\n{broken\n`,
    )
    await writeFile(
      join(folder, "events", "2026-03-02.jsonl"),
      `${JSON.stringify(run("hook stop", 9))}\n`,
    )
    await writeFile(join(folder, "events", "notes.txt"), "ignored")
    const loaded = await Effect.runPromise(loadRecords(folder))
    expect(loaded.records.map(({ command }) => command)).toEqual(["status", "hook stop"])
    expect(loaded.skipped).toBe(1)
  })

  test("a run file over the size limit is skipped with a warning, and the others are read", async () => {
    const id = "0123456789ab"
    await mkdir(join(folder, "events", id), { recursive: true })
    await writeFile(
      join(folder, "events", id, "2026-03-01.jsonl"),
      `${JSON.stringify(run("status", 3))}\n`,
    )
    // A sparse file: it has the size without taking the space.
    await Bun.write(
      join(folder, "events", id, "2026-03-02.jsonl"),
      new Uint8Array(MAX_FILE_BYTES + 1),
    )
    const loaded = await Effect.runPromise(loadRecords(folder))
    expect(loaded.records.map(({ command }) => command)).toEqual(["status"])
    expect(loaded.warnings).toHaveLength(1)
    expect(loaded.warnings[0]).toContain(`${id}/2026-03-02.jsonl`)
    expect(loaded.warnings[0]).toContain("skipped")
  })

  test("a line over the length limit is counted as skipped and never parsed", async () => {
    await mkdir(join(folder, "events"))
    await writeFile(
      join(folder, "events", "2026-03-01.jsonl"),
      `${JSON.stringify(run("a".repeat(MAX_LINE_CHARS), 3))}\n${JSON.stringify(run("status", 3))}\n`,
    )
    const loaded = await Effect.runPromise(loadRecords(folder))
    expect(loaded.records.map(({ command }) => command)).toEqual(["status"])
    expect(loaded.skipped).toBe(1)
    expect(decodeRecords(["x".repeat(MAX_LINE_CHARS + 1)]).skipped).toBe(1)
  })

  test("machine folders beyond the limit are left out with a warning", async () => {
    for (let index = 0; index <= MAX_MACHINES; index += 1) {
      const id = index.toString(16).padStart(12, "0")
      await mkdir(join(folder, "events", id), { recursive: true })
      await writeFile(
        join(folder, "events", id, "2026-03-01.jsonl"),
        `${JSON.stringify(run("status", 3))}\n`,
      )
    }
    const loaded = await Effect.runPromise(loadRecords(folder))
    expect(loaded.records).toHaveLength(MAX_MACHINES)
    expect(loaded.warnings).toHaveLength(1)
    expect(loaded.warnings[0]).toContain("beyond the limits")
  })

  test("a folder with no events has no records", async () => {
    expect(await Effect.runPromise(loadRecords(folder))).toEqual({
      records: [],
      skipped: 0,
      warnings: [],
      machines: [],
    })
  })

  const laptop = "a1b2c3d4e5f6"
  const desktop = "0123456789ab"
  const put = async (path: string, ...lines: ReadonlyArray<string>) => {
    await mkdir(dirname(join(folder, "events", path)), { recursive: true })
    await writeFile(join(folder, "events", path), `${lines.join("\n")}\n`)
  }

  test("reads the folder of each machine and marks every record with its machine", async () => {
    await put(`${laptop}/2026-03-01.jsonl`, JSON.stringify(run("status", 3)), "{broken")
    await put(`${desktop}/2026-03-01.jsonl`, JSON.stringify(run("hook stop", 9)))
    await put(`${desktop}/2026-03-02.jsonl`, JSON.stringify(run("status", 4)))
    const loaded = await Effect.runPromise(loadRecords(folder))
    expect(loaded.records.map(({ command, machine }) => [machine, command])).toEqual([
      [desktop, "hook stop"],
      [desktop, "status"],
      [laptop, "status"],
    ])
    expect(loaded.skipped).toBe(1)
    expect(loaded.machines).toEqual([
      { id: desktop, name: desktop },
      { id: laptop, name: laptop },
    ])
  })

  test("reads flat day files an older version wrote as the legacy machine", async () => {
    await put("2026-03-01.jsonl", JSON.stringify(run("intent show", 5)))
    await put(`${laptop}/2026-03-02.jsonl`, JSON.stringify(run("status", 3)))
    const loaded = await Effect.runPromise(loadRecords(folder))
    expect(loaded.records.map(({ command, machine }) => [machine, command])).toEqual([
      ["legacy", "intent show"],
      [laptop, "status"],
    ])
    expect(loaded.machines).toContainEqual({ id: "legacy", name: "legacy" })
  })

  test("names a machine by its meta file when that is a plain name, and this machine by its setting", async () => {
    await put(`${laptop}/2026-03-01.jsonl`, JSON.stringify(run("status", 3)))
    await put(`${desktop}/2026-03-01.jsonl`, JSON.stringify(run("status", 3)))
    await put(`${desktop}/meta.json`, JSON.stringify({ id: desktop, name: "desk" }))
    await put(`${laptop}/meta.json`, JSON.stringify({ id: laptop, name: "old name" }))
    const named = await Effect.runPromise(loadRecords(folder))
    expect(named.machines).toEqual([
      { id: desktop, name: "desk" },
      { id: laptop, name: "old name" },
    ])
    const self = await Effect.runPromise(loadRecords(folder, { id: laptop, name: "work laptop" }))
    expect(self.machines.find(({ id }) => id === laptop)?.name).toBe("work laptop")
    // A name that is not a plain label, or that looks like a key, is shown as the id.
    await put(`${desktop}/meta.json`, JSON.stringify({ name: "\u001b[2Jevil" }))
    await put(`${laptop}/meta.json`, JSON.stringify({ name: "sk-abcdefghijklmnopqrstuvwxyz" }))
    const hostile = await Effect.runPromise(loadRecords(folder))
    expect(hostile.machines.map(({ name }) => name)).toEqual([desktop, laptop])
  })

  test("never follows a link or a folder that is not a machine id", async () => {
    await writeFile(join(folder, "secret.jsonl"), JSON.stringify(run("hook stop", 1)))
    await mkdir(join(folder, "events", laptop), { recursive: true })
    await symlink(join(folder, "secret.jsonl"), join(folder, "events", laptop, "2026-03-01.jsonl"))
    await symlink(join(folder, "secret.jsonl"), join(folder, "events", "2026-03-02.jsonl"))
    await symlink(join(folder, "events", laptop), join(folder, "events", desktop))
    await put("not-a-machine/2026-03-01.jsonl", JSON.stringify(run("status", 3)))
    const loaded = await Effect.runPromise(loadRecords(folder))
    expect(loaded.records).toEqual([])
  })
})

describe("the report per machine", () => {
  const on = (machine: string, command: string, ms: number, over: Partial<ReportRecord> = {}) =>
    run(command, ms, { machine, ...over })
  const records = [
    on("a1b2c3d4e5f6", "status", 10),
    on("a1b2c3d4e5f6", "status", 30, { exit: 1 }),
    on("a1b2c3d4e5f6", "hook stop", 5),
    on("0123456789ab", "status", 100),
    run("status", 7),
  ]

  test("counts, p50, p95, failures and the last run of each machine, the busiest first", () => {
    const report = telemetryReport(records, {
      machines: [{ id: "a1b2c3d4e5f6", name: "laptop" }],
    })
    expect(report.runs).toBe(5)
    expect(report.machines).toEqual([
      {
        machine: "a1b2c3d4e5f6",
        name: "laptop",
        count: 3,
        p50: 10,
        p95: 30,
        failures: 1,
        first: "2026-03-01T10:00:00.000Z",
        last: "2026-03-01T10:00:00.000Z",
      },
      expect.objectContaining({
        machine: "0123456789ab",
        name: "0123456789ab",
        count: 1,
        p50: 100,
      }),
      expect.objectContaining({ machine: "legacy", name: "legacy", count: 1, p50: 7 }),
    ])
  })

  test("the text lists the machines with their names, and the JSON carries the same breakdown", () => {
    const report = telemetryReport(records, { machines: [{ id: "a1b2c3d4e5f6", name: "laptop" }] })
    const text = renderReportText(report)
    expect(text).toContain("Machines (busiest first):")
    expect(text).toContain("laptop (a1b2c3d4e5f6)")
    expect(text).toContain("0123456789ab")
    expect(text).toContain("legacy")
    expect(JSON.parse(renderReportJson(report)).machines).toHaveLength(3)
  })

  test("matchMachines finds a machine by its id or, ignoring case, by its name, and keeps every machine of one name", () => {
    const machines = [
      { id: "a1b2c3d4e5f6", name: "Laptop" },
      { id: "0123456789ab", name: "laptop" },
      { id: "ffffffffffff", name: "desk" },
    ]
    expect(matchMachines(machines, "a1b2c3d4e5f6")).toEqual(["a1b2c3d4e5f6"])
    expect(matchMachines(machines, "LAPTOP")).toEqual(["a1b2c3d4e5f6", "0123456789ab"])
    expect(matchMachines(machines, "nobody")).toEqual([])
  })
})
