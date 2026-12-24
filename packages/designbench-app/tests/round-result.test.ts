import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"

import { Effect } from "effect"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { buildBundle } from "../scripts/export-data.ts"
import { RunFacts } from "../src/components/round/facts.tsx"
import { RoundOutcome, leadReason } from "../src/components/round/result.tsx"
import { atCommit } from "../src/lib/format.ts"
import type { RoundRow, RunRow } from "../src/shared/data.ts"
import type { ScoreRow } from "../src/shared/evaluation.ts"
import { HUMAN_GROUP_IDS } from "../src/shared/groups.ts"
import type { Versus } from "../src/shared/groups.ts"
import { humanEvaluations, humanLead } from "../src/shared/human.ts"

const ROUND = "2026-12-web-4"
const OLD_ROUND = "2026-12-web-2"
const WHO = "39467981"

const bundle = await Effect.runPromise(
  buildBundle(resolve(import.meta.dir, "../../../benchmark/rounds")),
)
const round = bundle.rounds.find((row) => row.id === ROUND) as RoundRow
const runOf = (id: string, condition: RunRow["condition"]) =>
  bundle.runs.find((run) => run.round === id && run.condition === condition)

// The maintainer's marks of HolyAgent's five visions in web-4: HolyAgent better in ten comparisons,
// worse in eight, equal in two, while the judge put the baseline ahead.
const marks: ReadonlyArray<Versus> = [
  ...Array<Versus>(10).fill("better"),
  ...Array<Versus>(2).fill("equal"),
  ...Array<Versus>(8).fill("worse"),
]
const scores: ReadonlyArray<ScoreRow> = [1, 2, 3, 4, 5].flatMap((vision, v) =>
  HUMAN_GROUP_IDS.map((criterion, g) => ({
    id: `${WHO}:${ROUND}:holyagent:${vision}:${criterion}`,
    evaluator: WHO,
    writer: "DavidBasileFilho",
    round: ROUND,
    condition: "holyagent" as const,
    runId: "holyagent-web-r1",
    vision,
    criterion,
    score: 700,
    versus: marks[v * 4 + g] ?? "equal",
    updatedAt: 1,
  })),
)
const humans = humanEvaluations(scores, ROUND)

const outcome = (list = humans) =>
  renderToStaticMarkup(createElement(RoundOutcome, { round, humans: list }))

describe("the outcome card of a round", () => {
  test("leads with the judge's result and shows no human row when nobody evaluated", () => {
    const html = outcome([])
    expect(html).toContain("Judge")
    expect(html).toContain("763")
    expect(html).not.toContain("Human")
    expect(html).not.toContain("Better than the baseline")
  })

  test("shows a human evaluation as a result of its own beside the judge's, not a footnote", () => {
    const html = outcome()
    // The judge's result and the human's each carry a verdict, the evaluator and a score at the
    // same size: two conditions for the judge, HolyAgent and the comparison for the person.
    expect(html.match(/text-\[2\.75rem\]/g)).toHaveLength(4)
    expect(html).toContain("Human")
    expect(html).toContain("davidbasilefilho")
    expect(html).toContain("700")
    expect(html).toContain("Better than the baseline")
    expect(html).toContain("HolyAgent ahead")
    expect(html).toContain("Baseline ahead")
    expect(html).not.toContain("by davidbasilefilho")
  })

  test("names HolyAgent as its version at its short commit", () => {
    expect(atCommit("0.5.1", "e05330150809a074e3c84527184578cd8193cf28")).toBe("0.5.1 @ e053301")
    expect(outcome([])).toContain("0.5.1 @ e053301")
    expect(outcome()).toContain("0.5.1 @ e053301")
  })
})

describe("the lead of a human evaluation", () => {
  test("goes to HolyAgent when more of its comparisons are better than worse", () => {
    expect(humanLead(humans[0]!)).toEqual({
      verdict: "holyagent",
      better: 10,
      equal: 2,
      worse: 8,
      total: 20,
    })
  })

  test("goes to the baseline when worse leads, and is a tie when they match", () => {
    const base = humanLead(humans[0]!)
    expect(humanLead({ ...humans[0]!, marks: { better: 3, equal: 0, worse: 9 } }).verdict).toBe(
      "baseline",
    )
    expect(humanLead({ ...humans[0]!, marks: { better: 4, equal: 5, worse: 4 } }).verdict).toBe(
      "tie",
    )
    expect(leadReason(base)).toBe("Better than the baseline in 10 of 20 comparisons.")
    expect(leadReason({ ...base, verdict: "tie", better: 4, worse: 4, total: 13 })).toBe(
      "Better in 4 and worse in 4 of 13 comparisons.",
    )
  })
})

describe("how each run went", () => {
  const facts = (id: string) =>
    renderToStaticMarkup(
      createElement(RunFacts, {
        runs: { holyagent: runOf(id, "holyagent"), baseline: runOf(id, "baseline") },
      }),
    )

  test("names the cost as the API-equivalent figure and says it is not what was paid", () => {
    const html = facts(ROUND)
    expect(html).toContain("API-equivalent cost")
    expect(html).toContain("not what was paid")
    expect(html).not.toContain(">Cost<")
  })

  test("details the run: wakes, subagents, idle time and the token split", () => {
    const html = facts(ROUND)
    for (const label of [
      "Wakes",
      "Subagents",
      "Idle time",
      "Input tokens",
      "Output tokens",
      "Cache write tokens",
      "Cache read tokens",
    ])
      expect(html).toContain(label)
    expect(html).toContain("13 times")
    expect(html).toContain("15 spawned")
    expect(html).toContain("1.39M")
    expect(html).toContain("118.01M")
  })

  test("says a measurement is not recorded for a run that predates the metrics file", () => {
    expect(runOf(OLD_ROUND, "holyagent")?.metrics).toBeNull()
    expect(facts(OLD_ROUND)).toContain("not recorded")
  })
})
