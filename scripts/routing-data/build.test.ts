import { describe, expect, test } from "bun:test"

import { parseCsv } from "../../packages/core/src/routing/primary-data.ts"
import { buildCsv, type BuildInputs } from "./build.ts"
import {
  aaVariants,
  balanced,
  cognitionPayload,
  flightText,
  scaleVariants,
  terminalBenchEntries,
} from "./extract.ts"

const flightPage = (...payloads: ReadonlyArray<string>): string =>
  payloads
    .map((payload) => `<script>self.__next_f.push([1,${JSON.stringify(payload)}])</script>`)
    .join("")

describe("the extractors read each source's embedded data", () => {
  test("flightText joins and unescapes the chunks of a rendered page", () => {
    expect(flightText(flightPage('{"a":"x', 'y"}'))).toBe('{"a":"xy"}')
  })

  test("balanced skips braces inside strings", () => {
    expect(balanced('x {"a":"}{","b":[1,{"c":2}]} tail', 2)).toBe('{"a":"}{","b":[1,{"c":2}]}')
    expect(balanced('{"open":', 0)).toBeUndefined()
  })

  test("the four leaderboards' records are found in their flight text", () => {
    const entry = {
      id: "e1",
      rank: 3,
      metadata: {
        model_display: { label: "Sonnet 5.5" },
        agent_display: { label: "Claude Code" },
        reasoning_effort: "max",
      },
      metrics: { accuracy: 63.94 },
    }
    const flight = flightText(
      flightPage(
        `noise {"payload":{"models":["m"],"harness":{"m":"Claude Code"},"data":{}}} noise`,
        `{"rows":[${JSON.stringify(entry)}]}`,
        `"variants":[{"key":"qna","label":"QnA","entries":[]}]`,
        `{"agents":[{"id":"v1","displayLabel":"Claude Code - Claude Sonnet 5.5 (Max)","indexScore":0.5633}]}`,
      ),
    )
    expect(cognitionPayload(flight).harness).toEqual({ m: "Claude Code" })
    expect(terminalBenchEntries(flight)).toEqual([entry])
    expect(scaleVariants(flight).map(({ key }) => key)).toEqual(["qna"])
    expect(aaVariants(flight).map(({ id }) => id)).toEqual(["v1"])
  })
})

const inputs: BuildInputs = {
  cognition: {
    harness: { "Claude Sonnet 5.5": "Claude Code" },
    data: {
      "Claude Sonnet 5.5": {
        low: { main: { new_score: 0.1, correct: 0.2 } },
        max: { main: { new_score: 0.42, correct: 0.5 } },
      },
    },
  },
  terminalBench: [
    {
      id: "e1",
      rank: 1,
      metadata: {
        model_display: { label: "Sonnet 5.5" },
        agent_display: { label: "Claude Code" },
        reasoning_effort: "max",
      },
      metrics: { accuracy: 60 },
    },
  ],
  scale: [
    {
      key: "qna",
      label: "QnA",
      entries: [{ model: "Claude Sonnet 5.5 (Claude Code) max", score: 75, rank: 1 }],
    },
  ],
  aa: [
    {
      id: "v1",
      displayLabel: "Claude Code - Claude Sonnet 5.5 (Max)",
      indexScore: 0.5633,
    },
  ],
  costs: [
    {
      slug: "claude-sonnet-5.5",
      url: "https://www.mypriors.com/models/claude-sonnet-5.5?r=general&tab=effort",
      status: 200,
      costBasis: "subscription",
      rows: [{ effort: "max", score: 1, costUsd: 0.0152061234 }],
      visible: [],
    },
  ],
  retrieved: "2026-12-10",
}

describe("buildCsv applies AA's method to the publishers' numbers", () => {
  const built = buildCsv(inputs)
  const index = parseCsv(built.index)
  const sonnet = (effort: string) =>
    index.find(
      (row) => row.harness === "Claude Code" && row.model === "Sonnet 5.5" && row.effort === effort,
    )

  test("the index is the mean of the three components, only where all three exist", () => {
    expect(sonnet("max")).toMatchObject({ computed_index: "59", aa_published: "56.33" })
    expect(sonnet("low")).toMatchObject({
      computed_index: "none",
      aa_published: "not published",
      components_missing: "Terminal-Bench 4.1; SWE-Atlas-QnA (SWE Atlas v1.1 QnA lane)",
    })
  })

  test("a value no source has is missing, never filled in from another effort or model", () => {
    const rows = parseCsv(built.components)
    const missing = rows.filter((row) => row.score === "missing")
    expect(missing.length).toBeGreaterThan(0)
    for (const row of rows) expect(row.source_url).toMatch(/^https:\/\//)
    expect(
      rows.find(
        (row) =>
          row.model === "Sonnet 5.5" &&
          row.effort === "medium" &&
          row.benchmark === "FrontierCode 2.0",
      ),
    ).toMatchObject({ score: "missing" })
  })

  test("the join keeps the cost to six significant digits and divides only where both exist", () => {
    const joined = parseCsv(built.joined)
    const row = (effort: string) =>
      joined.find((candidate) => candidate.model === "Sonnet 5.5" && candidate.effort === effort)
    expect(row("max")).toMatchObject({ cost: "0.0152061", points_per_dollar: "3880" })
    expect(row("low")).toMatchObject({ cost: "missing", points_per_dollar: "none" })
  })

  test("a MyPriors page that is not in subscription mode is refused", () => {
    expect(() =>
      buildCsv({ ...inputs, costs: [{ ...inputs.costs[0]!, costBasis: "api" }] }),
    ).toThrow("not subscription")
  })
})
