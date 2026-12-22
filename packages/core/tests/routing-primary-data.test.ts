import { describe, expect, test } from "bun:test"

import {
  AA_BENCHMARKS,
  AA_COMPONENT_ROWS,
  BENCHMARKS,
  COMPONENT_ROWS,
  COST_ROWS,
  INDEX_ROWS,
  JOINED_ROWS,
  componentScore,
  computedIndex,
  decodeComponentRows,
  parseCsv,
  subscriptionCost,
  type Benchmark,
} from "../src/routing/primary-data.ts"

/** The page each component's score may come from: the benchmark's own publisher. */
const PRIMARY_URL: Readonly<Record<Benchmark, string>> = {
  [BENCHMARKS.frontierCode]: "https://cognition.com/frontiercode",
  [BENCHMARKS.terminalBench]:
    "https://hub.harborframework.com/datasets/terminal-bench/terminal-bench/5?tab=leaderboard&leaderboard=4-1-0",
  [BENCHMARKS.sweAtlasQna]: "https://labs.scale.com/leaderboard/swe-atlas",
}

const round = (value: number, places: number): number => Number(value.toFixed(places))

describe("the routing dataset's rows come only from primary sources", () => {
  test("every component row, measured or missing, names its benchmark's own publisher and a retrieval date", () => {
    expect(COMPONENT_ROWS.length).toBeGreaterThan(0)
    for (const row of COMPONENT_ROWS) {
      expect(row.sourceUrl, `${row.harness} ${row.model} ${row.effort} ${row.benchmark}`).toBe(
        PRIMARY_URL[row.benchmark],
      )
      expect(row.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  test("a score is a finite percentage, and no row comes from AA's pages or a secondary aggregator", () => {
    for (const row of COMPONENT_ROWS) {
      if (row.score !== "missing") {
        expect(Number.isFinite(row.score)).toBe(true)
        expect(row.score).toBeGreaterThanOrEqual(0)
        expect(row.score).toBeLessThanOrEqual(100)
      }
      expect(new URL(row.sourceUrl).host).not.toMatch(
        /artificialanalysis|benchlm|datalearner|mypriors/,
      )
    }
  })

  test("no recorded row is an estimate: estimates are computed, with their mark, and never stored", () => {
    for (const row of [...COMPONENT_ROWS, ...AA_COMPONENT_ROWS])
      expect(row.note).not.toMatch(/proxy|estimat|interpolat|calibrat/i)
  })

  test("AA's own runs are rows of their own, from AA's page, under names no publisher row has", () => {
    expect(AA_COMPONENT_ROWS.length).toBeGreaterThan(0)
    for (const row of AA_COMPONENT_ROWS) {
      expect(row.sourceUrl).toBe("https://artificialanalysis.ai/agents/coding-agents")
      expect(row.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(row.score).toBeGreaterThanOrEqual(0)
      expect(row.score).toBeLessThanOrEqual(100)
    }
    const publishers = new Set<string>(Object.values(BENCHMARKS))
    for (const name of Object.values(AA_BENCHMARKS)) expect(publishers.has(name)).toBe(false)
  })

  test("the mean of AA's three components is the index AA publishes for the variant", () => {
    const published = INDEX_ROWS.filter((row) => row.aaPublished !== "not published")
    expect(published.length).toBeGreaterThan(0)
    for (const { harness, model, effort, aaPublished } of published) {
      const parts = AA_COMPONENT_ROWS.filter(
        (row) => row.harness === harness && row.model === model && row.effort === effort,
      )
      const label = `${harness} ${model} ${effort}`
      expect(parts.length, label).toBe(3)
      const mean = parts.reduce((sum, { score }) => sum + score, 0) / 3
      expect(Math.abs(mean - Number(aaPublished)), label).toBeLessThan(0.011)
    }
  })

  test("every cost row is a MyPriors model page with a retrieval date, and a cost is positive or missing", () => {
    expect(COST_ROWS.length).toBeGreaterThan(0)
    for (const row of COST_ROWS) {
      expect(row.sourceUrl).toMatch(
        /^https:\/\/www\.mypriors\.com\/models\/[\w.-]+\?r=general&tab=effort$/,
      )
      expect(row.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      if (row.usd !== "missing") expect(row.usd).toBeGreaterThan(0)
    }
  })
})

describe("the index and the join follow AA's method over the components", () => {
  test("an index is the mean of its three components from one harness, model and effort, and none otherwise", () => {
    for (const row of INDEX_ROWS) {
      const parts = Object.values(BENCHMARKS).map((benchmark) =>
        componentScore(row.harness, row.model, row.effort, benchmark),
      )
      const complete = parts.every((part) => part !== undefined)
      if (complete)
        expect(row.computed, `${row.harness} ${row.model} ${row.effort}`).toBe(
          round(parts.reduce<number>((sum, part) => sum + (part ?? 0), 0) / 3, 2),
        )
      else expect(row.computed, `${row.harness} ${row.model} ${row.effort}`).toBe("none")
    }
  })

  test("only max has a measured index: Terminal-Bench 4.1 and SWE-Atlas-QnA publish no other effort", () => {
    const computed = INDEX_ROWS.filter((row) => row.computed !== "none")
    expect(computed.length).toBeGreaterThan(0)
    for (const row of computed) expect(row.effort).toBe("max")
    for (const row of COMPONENT_ROWS)
      if (
        row.score !== "missing" &&
        row.effort !== "max" &&
        row.benchmark !== BENCHMARKS.frontierCode
      )
        expect(row.effort, `${row.harness} ${row.model} ${row.benchmark}`).not.toMatch(
          /^(low|medium|high|xhigh)$/,
        )
  })

  test("FrontierCode 2.0 is the only component with per-effort rows for the Claude Code models", () => {
    for (const model of [
      "Fable 5.2",
      "Opus 5.6",
      "Sonnet 5.6",
      "Opus 5.5",
      "Sonnet 5.5",
      "Haiku 5.5",
    ])
      for (const effort of ["low", "medium", "high", "xhigh", "max"])
        expect(
          componentScore("Claude Code", model, effort, BENCHMARKS.frontierCode),
        ).toBeGreaterThan(0)
    expect(computedIndex("Claude Code", "Sonnet 5.5", "xhigh")).toBeUndefined()
    expect(computedIndex("Claude Code", "Sonnet 5.5", "max")).toBe(60.12)
  })

  test("a joined row is its index over its cost, rounded, and none where either is missing", () => {
    for (const row of JOINED_ROWS) {
      const label = `${row.harness} ${row.model} ${row.effort}`
      expect(row.index, label).toBe(computedIndex(row.harness, row.model, row.effort) ?? "none")
      expect(row.cost, label).toBe(subscriptionCost(row.model, row.effort) ?? "missing")
      if (row.index === "none" || row.cost === "missing") expect(row.pointsPerDollar).toBe("none")
      else expect(row.pointsPerDollar, label).toBe(Math.round(row.index / row.cost))
    }
  })
})

describe("the CSV reader", () => {
  test("reads quoted commas and doubled quotes, and tolerates CRLF and a missing final newline", () => {
    expect(parseCsv('a,b\r\n1,"x, ""y"""\r\n2,z')).toEqual([
      { a: "1", b: 'x, "y"' },
      { a: "2", b: "z" },
    ])
  })

  test("rejects a row with the wrong number of fields and an unterminated quote", () => {
    expect(() => parseCsv("a,b\n1\n")).toThrow("row 2")
    expect(() => parseCsv('a\n"open\n')).toThrow("quoted")
  })
})

describe("a score cell is a number or `missing`, never blank", () => {
  const header = "harness,model,effort,benchmark,score,source_url,retrieved,note"
  const row = (score: string) =>
    `${header}\nClaude Code,Sonnet 5.5,max,Terminal-Bench 4.1,${score},https://example.com,2026-12-10,n\n`

  test("a number and `missing` decode", () => {
    expect(decodeComponentRows(row("63.5"))[0]?.score).toBe(63.5)
    expect(decodeComponentRows(row("missing"))[0]?.score).toBe("missing")
  })

  test("an empty cell is refused, not read as a score of 0", () => {
    expect(() => decodeComponentRows(row(""))).toThrow()
  })

  test("a word that is not `missing` is refused", () => {
    expect(() => decodeComponentRows(row("blocked: 403"))).toThrow()
  })
})
