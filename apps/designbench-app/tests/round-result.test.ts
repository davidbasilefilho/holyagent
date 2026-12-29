import { describe, expect, test } from "bun:test"

import type { ScoreRow } from "../src/shared/evaluation.ts"
import { HUMAN_GROUP_IDS } from "../src/shared/groups.ts"
import type { Versus } from "../src/shared/groups.ts"
import { humanEvaluations, humanLead } from "../src/shared/human.ts"

const ROUND = "2026-12-web-4"
const WHO = "39467981"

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
    expect(humanLead({ ...humans[0]!, marks: { better: 3, equal: 0, worse: 9 } }).verdict).toBe(
      "baseline",
    )
    expect(humanLead({ ...humans[0]!, marks: { better: 4, equal: 5, worse: 4 } }).verdict).toBe(
      "tie",
    )
  })
})
