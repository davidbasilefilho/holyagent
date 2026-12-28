import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { runMean } from "../../../scripts/benchmark/scores.ts"
import { buildExport } from "../src/server/evaluations.ts"
import type { ScoreRow } from "../src/shared/evaluation.ts"
import { HUMAN_GROUP_IDS } from "../src/shared/groups.ts"
import { humanEvaluations } from "../src/shared/human.ts"

const ROUND = "2026-12-web-4"
const WHO = "39467981"

// The maintainer's stars and comparisons of HolyAgent's five visions in 2026-12-web-4, vision by
// vision, in the order of the groups he scores.
const WEB_4: Readonly<
  Record<string, ReadonlyArray<readonly [number, "worse" | "equal" | "better"]>>
> = {
  look: [
    [500, "worse"],
    [800, "worse"],
    [900, "worse"],
    [1000, "better"],
    [400, "worse"],
  ],
  arrangement: [
    [500, "equal"],
    [300, "worse"],
    [500, "better"],
    [900, "better"],
    [100, "equal"],
  ],
  adapts: [
    [500, "worse"],
    [1000, "better"],
    [1000, "better"],
    [1000, "better"],
    [700, "worse"],
  ],
  feel: [
    [700, "worse"],
    [1000, "better"],
    [900, "better"],
    [1000, "better"],
    [1000, "better"],
  ],
}

const row = (
  vision: number,
  criterion: string,
  score: number,
  versus: ScoreRow["versus"],
  overrides: Partial<ScoreRow> = {},
): ScoreRow => ({
  id: `${WHO}:${ROUND}:holyagent:${vision}:${criterion}`,
  evaluator: WHO,
  writer: "DavidBasileFilho",
  round: ROUND,
  condition: "holyagent",
  runId: "holyagent-web-r1",
  vision,
  criterion,
  score,
  ...(versus === undefined ? {} : { versus }),
  updatedAt: 1,
  ...overrides,
})

const web4 = (): ReadonlyArray<ScoreRow> => [
  ...Object.entries(WEB_4).flatMap(([group, marks]) =>
    marks.map(([score, versus], index) => row(index + 1, group, score, versus)),
  ),
  // The Brief is the judge's: a person's stored row under it counts for nothing.
  ...[1, 2, 3, 4, 5].map((vision) => row(vision, "brief", 1000, "equal")),
]

describe("the human evaluation of a round", () => {
  test("sums up a finished evaluation: run mean, group means, visions finished and marks", () => {
    const [human, ...others] = humanEvaluations(web4(), ROUND)
    expect(others).toEqual([])
    expect(human).toMatchObject({
      evaluator: WHO,
      name: "davidbasilefilho",
      finished: 5,
      mean: 665,
    })
    expect(human?.groups.map((group) => [group.id, group.mean, group.scored])).toEqual([
      ["look", 720, 5],
      ["arrangement", 460, 5],
      ["adapts", 840, 5],
      ["feel", 920, 5],
    ])
    expect(human?.groups[0]?.marks).toEqual({ worse: 4, equal: 0, better: 1 })
    expect(human?.marks).toEqual({ worse: 8, equal: 2, better: 10 })
  })

  test("has the run mean the dev schema's export computes from the same rows", async () => {
    const exported = await Effect.runPromise(buildExport(WHO, ROUND, web4(), []))
    const [run] = exported.evaluation.runs
    expect(run).toBeDefined()
    expect(humanEvaluations(web4(), ROUND)[0]?.mean).toBe(Math.round(runMean(run!)))
  })

  test("counts a group once it has stars and a comparison, so a half-scored vision is unfinished", () => {
    const rows = [
      ...HUMAN_GROUP_IDS.map((group) => row(1, group, 800, "better")),
      row(2, "look", 600, "equal"),
      // Stars with no comparison yet: not scored.
      row(2, "arrangement", 100, undefined),
    ]
    const [human] = humanEvaluations(rows, ROUND)
    expect(human?.finished).toBe(1)
    expect(human?.groups.map((group) => group.scored)).toEqual([2, 1, 1, 1])
    expect(human?.groups[1]?.mean).toBe(800)
  })

  test("leaves out other rounds, the baseline's rows and an evaluator with nothing scored", () => {
    const rows = [
      row(1, "look", 700, "better", { round: "2026-12-web-3" }),
      row(1, "look", 700, "better", { condition: "baseline" }),
      row(1, "look", 700, undefined, { evaluator: "7" }),
      row(1, "look", 400, "worse", { evaluator: "8", writer: "second" }),
    ]
    expect(humanEvaluations(rows, ROUND).map((human) => human.name)).toEqual(["second"])
    expect(humanEvaluations([], ROUND)).toEqual([])
  })
})
