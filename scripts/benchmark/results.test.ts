import { Database } from "bun:sqlite"
import { describe, expect, test } from "bun:test"

import {
  CONDITION_ORDER,
  compareRounds,
  INDEX_SCHEMA,
  parseChanges,
  renderCompare,
  renderHome,
  renderRound,
  type RoundRow,
  roundParams,
  type RunRow,
  runParams,
  SELECT_ROUNDS,
  SELECT_RUNS,
  summarizeRounds,
  toRoundRow,
  toRunRow,
  UPSERT_ROUND,
  UPSERT_RUN,
} from "./results.ts"
import { CONDITIONS } from "./schema.ts"

const aRound = (round: string, overrides: Partial<RoundRow> = {}): RoundRow => ({
  round,
  version: "0.5.0",
  commitSha: "a".repeat(40),
  startedAt: "2026-12-14T10:00:00Z",
  endedAt: "2026-12-14T11:00:00Z",
  verdict: null,
  verdictNote: null,
  judgeHolyagent: null,
  judgeBaseline: null,
  judgeMax: null,
  hasJudge: false,
  invalid: null,
  changes: [],
  ...overrides,
})

const aRun = (round: string, condition: string, overrides: Partial<RunRow> = {}): RunRow => ({
  round,
  runId: `${condition}-web-r1`,
  condition,
  cell: "web | cell",
  model: "opus",
  effort: "high",
  exitStatus: "completed",
  turns: 40,
  costUsd: 2,
  durationS: 600,
  gatesPassed: 5,
  gatesTotal: 6,
  startedAt: "2026-12-14T10:00:00Z",
  endedAt: "2026-12-14T10:10:00Z",
  ...overrides,
})

/** Three rounds over two versions; the middle one is invalid. */
const history = () => {
  const rounds = [
    aRound("r1", { startedAt: "2026-12-10T10:00:00Z", version: "0.5.0" }),
    aRound("r2", {
      startedAt: "2026-12-11T10:00:00Z",
      version: "0.5.0",
      invalid: "background agents were stopped",
    }),
    aRound("r3", {
      startedAt: "2026-12-12T10:00:00Z",
      version: "0.6.0",
      commitSha: "b".repeat(40),
    }),
  ]
  const runs = [
    aRun("r1", "holyagent", { gatesPassed: 4, turns: 60, costUsd: 3 }),
    aRun("r1", "baseline", { gatesPassed: 5, turns: 50, costUsd: 2 }),
    aRun("r2", "holyagent", { gatesPassed: 1, turns: 10, costUsd: 0.5 }),
    aRun("r2", "baseline", { gatesPassed: 1, turns: 10, costUsd: 0.5 }),
    aRun("r3", "holyagent", { gatesPassed: 6, turns: 40, costUsd: 2.5 }),
    aRun("r3", "baseline", { gatesPassed: 5, turns: 55, costUsd: 2 }),
  ]
  return summarizeRounds(rounds, runs)
}

const table = (key: string, includeInvalid: boolean) => {
  const found = compareRounds(history(), { includeInvalid }).find(
    (entry) => entry.metric.key === key,
  )
  if (found === undefined) throw new Error(`no ${key} table`)
  return found.rows
}

describe("the summary of each round", () => {
  test("lists the conditions in the schema's order", () => {
    expect(CONDITION_ORDER).toEqual(CONDITIONS)
  })

  test("orders the rounds by their first run and averages each condition's runs", () => {
    const summaries = summarizeRounds(
      [
        aRound("late", { startedAt: "2026-12-12T10:00:00Z" }),
        aRound("early", { startedAt: "2026-12-10T10:00:00Z" }),
      ],
      [
        aRun("early", "holyagent", { gatesPassed: 6, costUsd: 1, turns: 10 }),
        aRun("early", "holyagent", {
          runId: "holyagent-web-r2",
          gatesPassed: 4,
          costUsd: 3,
          turns: 30,
        }),
        aRun("early", "baseline", { gatesPassed: null, costUsd: null }),
      ],
    )
    expect(summaries.map((summary) => summary.round.round)).toEqual(["early", "late"])
    const [holyagent, baseline] = summaries[0]?.conditions ?? []
    expect(holyagent).toMatchObject({
      runs: 2,
      captured: 2,
      gates: 5,
      gatesTotal: 6,
      cost: 2,
      turns: 20,
    })
    expect(baseline).toMatchObject({ runs: 1, captured: 0, gates: null, cost: null })
    expect(summaries[1]?.conditions[0]).toMatchObject({ runs: 0, gates: null, turns: null })
  })

  test("turns the judge's total into a share of its maximum", () => {
    const [summary] = summarizeRounds(
      [aRound("r1", { judgeHolyagent: 498, judgeBaseline: 603, judgeMax: 750 })],
      [aRun("r1", "holyagent"), aRun("r1", "baseline")],
    )
    expect(summary?.conditions[0]).toMatchObject({ scoreRaw: 498, scoreMax: 750 })
    expect(summary?.conditions[0]?.score).toBeCloseTo(66.4, 1)
    expect(summary?.conditions[1]?.score).toBeCloseTo(80.4, 1)
  })
})

describe("the comparison over versions", () => {
  test("shows how a condition moved from one round to the next, and when the version changed", () => {
    const gates = table("gates", false)
    expect(gates.map((row) => row.round)).toEqual(["r1", "r2", "r3"])
    expect(gates[0]?.cells["holyagent"]).toEqual({ value: 4, delta: null })
    expect(gates[0]?.versionChanged).toBe(false)
    expect(gates[2]?.versionChanged).toBe(true)
    expect(gates[2]?.cells["holyagent"]).toEqual({ value: 6, delta: 2 })
    expect(gates[2]?.cells["baseline"]).toEqual({ value: 5, delta: 0 })
  })

  test("leaves an invalid round out of the deltas by default and counts it on request", () => {
    const excluded = table("turns", false)
    expect(excluded[1]).toMatchObject({ invalid: "background agents were stopped" })
    expect(excluded[1]?.cells["holyagent"]).toEqual({ value: 10, delta: null })
    expect(excluded[2]?.cells["holyagent"]).toEqual({ value: 40, delta: -20 })

    const counted = table("turns", true)
    expect(counted[1]?.cells["holyagent"]).toEqual({ value: 10, delta: -50 })
    expect(counted[2]?.cells["holyagent"]).toEqual({ value: 40, delta: 30 })
  })

  test("gives the gap between the conditions and tells a missing value from a zero", () => {
    const cost = table("cost", false)
    expect(cost[0]?.gap).toBe(1)
    expect(cost[2]?.gap).toBe(0.5)
    const score = table("score", false)
    expect(score[0]?.cells["holyagent"]).toEqual({ value: null, delta: null })
    expect(score[0]?.gap).toBeNull()
  })

  test("renders one table per metric with the marks a reader needs", () => {
    const html = renderCompare(history(), { includeInvalid: false })
    expect(html).toContain("Gates passed")
    expect(html).toContain("Time per run")
    expect(html).toContain("new version")
    expect(html).toContain("background agents were stopped")
    expect(html).toContain("/compare?invalid=1")
    expect(renderCompare(history(), { includeInvalid: true })).toContain(
      `href="/compare">Leave invalid`,
    )
  })
})

describe("the pages", () => {
  test("the home page lists every round in order with version, commit, scores, verdict and changes", () => {
    const summaries = summarizeRounds(
      [
        aRound("2026-12-web-2", {
          startedAt: "2026-12-15T12:00:00Z",
          version: "0.5.9",
          commitSha: "4fe8fac95041e4c96eb45df873f0341e51d0b2be",
          judgeHolyagent: 498,
          judgeBaseline: 603,
          judgeMax: 750,
          verdict: "baseline",
          verdictNote: "A wins (603 vs 498 of 750).",
          changes: [{ title: "fix print mode", pr: 329 }],
        }),
        aRound("2026-12-web-1", {
          startedAt: "2026-12-15T00:00:00Z",
          invalid: "print mode stopped agents",
        }),
      ],
      [aRun("2026-12-web-2", "holyagent"), aRun("2026-12-web-2", "baseline")],
    )
    const html = renderHome(summaries)
    expect(html.indexOf("2026-12-web-1")).toBeLessThan(html.indexOf("2026-12-web-2"))
    expect(html).toContain("0.5.9 @ 4fe8fac95")
    expect(html).toContain("2026-12-15")
    expect(html).toContain("80.4%")
    expect(html).toContain("<strong>baseline</strong>")
    expect(html).toContain("invalid")
    expect(html).toContain("print mode stopped agents")
    expect(html).toContain('href="/compare"')
  })

  test("a round page lists its changes, links the judge report and escapes what rounds say", () => {
    const [summary] = summarizeRounds(
      [
        aRound("r1", {
          hasJudge: true,
          changes: [
            { title: "<b>bold</b>", pr: 5, url: "https://github.com/o/r/pull/5" },
            { title: "no link" },
          ],
        }),
      ],
      [aRun("r1", "holyagent")],
    )
    if (summary === undefined) throw new Error("no summary")
    const html = renderRound(summary, [aRun("r1", "holyagent")])
    expect(html).toContain('<a href="https://github.com/o/r/pull/5">#5 &lt;b&gt;bold&lt;/b&gt;</a>')
    expect(html).toContain("/files/r1/judge/report.md")
    expect(html).toContain('href="/rounds/r1/holyagent-web-r1"')
    expect(html).not.toContain("<b>bold</b>")
  })

  test("a change with a link that is not https is shown without it", () => {
    expect(
      parseChanges(JSON.stringify([{ title: "x", url: "javascript:alert(1)" }, { title: 3 }, 7])),
    ).toEqual([{ title: "x" }])
    expect(parseChanges("not json")).toEqual([])
    expect(parseChanges(null)).toEqual([])
  })
})

describe("the index in a database", () => {
  const open = () => {
    const db = new Database(":memory:")
    for (const sql of INDEX_SCHEMA) db.run(sql)
    return db
  }

  test("writing a round and its runs twice leaves one row of each and the second values win", () => {
    const db = open()
    const write = (round: RoundRow, run: RunRow) => {
      db.prepare(UPSERT_ROUND).run(...roundParams(round))
      db.prepare(UPSERT_RUN).run(...runParams(run))
    }
    write(aRound("r1", { verdict: "tie" }), aRun("r1", "holyagent", { turns: 10 }))
    write(
      aRound("r1", { verdict: "baseline", changes: [{ title: "a", pr: 1 }] }),
      aRun("r1", "holyagent", { turns: 12 }),
    )
    expect(db.query("SELECT count(*) AS n FROM rounds").get()).toEqual({ n: 1 })
    expect(db.query("SELECT count(*) AS n FROM runs").get()).toEqual({ n: 1 })
    const rounds = db.query(SELECT_ROUNDS).all() as Array<Record<string, unknown>>
    expect(rounds.map(toRoundRow)).toEqual([
      aRound("r1", { verdict: "baseline", changes: [{ title: "a", pr: 1 }] }),
    ])
    const runs = db.query(SELECT_RUNS).all() as Array<Record<string, unknown>>
    expect(runs.map(toRunRow)).toEqual([aRun("r1", "holyagent", { turns: 12 })])
  })

  test("the schema can be created again without losing rows", () => {
    const db = open()
    db.prepare(UPSERT_ROUND).run(...roundParams(aRound("r1")))
    for (const sql of INDEX_SCHEMA) db.run(sql)
    expect(db.query("SELECT count(*) AS n FROM rounds").get()).toEqual({ n: 1 })
  })
})
