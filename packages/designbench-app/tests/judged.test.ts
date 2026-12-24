import { describe, expect, test } from "bun:test"

import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { judgedLines, judgedPoints } from "../src/components/evaluate/model.ts"
import { CriteriaTable } from "../src/components/round/criteria.tsx"
import { JudgeReport } from "../src/components/round/judge.tsx"
import { meanLines, scoreLabel } from "../src/lib/rubric.ts"
import type { JudgeNoteRow, JudgeScoreRow, RunRow } from "../src/shared/data.ts"
import { GROUPS, GROUP_IDS, groupById } from "../src/shared/groups.ts"
import { CRITERION_IDS } from "../src/shared/rubric.ts"
import { rubricVersion } from "../src/shared/types.ts"

const ROUND = "2026-12-web-9"
const AT = { round: ROUND, condition: "holyagent", vision: 2 }

const score = (criterion: string, points: number, vision = 2): JudgeScoreRow => ({
  id: `${ROUND}/holyagent/${vision}/${criterion}`,
  round: ROUND,
  condition: "holyagent",
  runId: "holyagent-web-r1",
  evaluator: "blinded-judge",
  vision,
  criterion: criterion as JudgeScoreRow["criterion"],
  score: points,
  note: `${criterion} at 375, 768 and 1280`,
})

const point = (criterion: string, rank: number, vision = 2): JudgeNoteRow => ({
  id: `${ROUND}/holyagent/${vision}/A${vision}-${rank}`,
  round: ROUND,
  condition: "holyagent",
  runId: "holyagent-web-r1",
  evaluator: "blinded-judge",
  vision,
  noteId: `A${vision}-${rank}`,
  element: "Task list",
  criterion: criterion as JudgeNoteRow["criterion"],
  note: "Steps: open at 375. Expected: no clip. Actual: a clip.",
  widths: [375],
  rank,
  optional: false,
  pattern: null,
})

const aRun = (overrides: Partial<RunRow>): RunRow =>
  ({ type: "web", judgeMean: 640, criterionMeans: null, groupMeans: null, ...overrides }) as RunRow

const every = <Id extends string>(ids: ReadonlyArray<Id>, value: number) =>
  Object.fromEntries(ids.map((id) => [id, value])) as Record<Id, number>
const criterionMeans = every(CRITERION_IDS, 600)
const groupMeans = every(GROUP_IDS, 700)
const byCriterion = aRun({ criterionMeans, groupMeans })
const byGroup = aRun({ criterionMeans: null, groupMeans })

describe("what a judge scored, as the site names it", () => {
  test("is a group's label for a group id and the round type's own heading for a criterion", () => {
    expect(scoreLabel("arrangement", "web")).toBe("Layout")
    expect(scoreLabel("brief", "tui")).toBe("Brief")
    expect(scoreLabel("placement", "tui")).toBe("Placement and key hints")
    expect(scoreLabel("no-such-score", "web")).toBe("no-such-score")
  })

  test("keeps the rubric a person's file names as the type's rubric scored by criterion", () => {
    expect(rubricVersion("web")).toBe("web-v1")
    expect(rubricVersion("tui")).toBe("tui-v1")
    expect(rubricVersion("desktop")).toBe("desktop-v1")
  })
})

describe("the lines of a table of judge means", () => {
  test("are the 15 criteria while every judged run was scored by criterion, or none was judged", () => {
    expect(meanLines("web", [byCriterion, byCriterion]).by).toBe("criterion")
    expect(meanLines("web", [byCriterion, byCriterion]).lines).toHaveLength(15)
    expect(meanLines("web", [undefined, undefined]).by).toBe("criterion")
    expect(meanLines("web", [byCriterion, aRun({ judgeMean: null })]).by).toBe("criterion")
  })

  test("are the five groups as soon as one judged run has no score on a criterion", () => {
    const { by, lines } = meanLines("web", [byCriterion, byGroup])
    expect(by).toBe("group")
    expect(lines.map((line) => line.id)).toEqual([...GROUP_IDS])
    expect(lines.map((line) => line.label)).toEqual(GROUPS.map((group) => group.label))
  })

  test("line up a run judged by criterion and one judged by group on the group's mean", () => {
    const older = aRun({ criterionMeans, groupMeans: { ...groupMeans, look: 600 } })
    const [look] = meanLines("web", [older, byGroup]).lines
    expect(look?.of(older)).toBe(600)
    expect(look?.of(byGroup)).toBe(700)
    expect(look?.of(undefined)).toBeNull()
    expect(look?.of(aRun({ groupMeans: null }))).toBeNull()
  })

  test("name the round type's own labels when the lines are criteria", () => {
    const placement = meanLines("tui", [byCriterion]).lines.find((line) => line.id === "placement")
    expect(placement?.label).toBe("Placement and key hints")
    expect(placement?.of(byCriterion)).toBe(600)
  })
})

describe("the criteria table of a round", () => {
  const table = (run: RunRow) =>
    renderToStaticMarkup(
      createElement(CriteriaTable, { type: "web", runs: { baseline: undefined, holyagent: run } }),
    )

  test("lists the five groups of a round judged by group, with each group's mean", () => {
    const markup = table(aRun({ groupMeans: { ...groupMeans, feel: 655 } }))
    for (const group of GROUPS) expect(markup).toContain(group.label)
    expect(markup).toContain("Group means of both conditions")
    expect(markup).toContain("655")
    expect(markup).not.toContain("Composition")
  })

  test("keeps the 15 criteria of a round judged by criterion", () => {
    const markup = table(byCriterion)
    expect(markup).toContain("Criterion means of both conditions")
    expect(markup).toContain("Composition")
    expect(markup).not.toContain(">Look<")
  })
})

describe("the judge's report of a vision", () => {
  const report = (scores: ReadonlyArray<JudgeScoreRow>) =>
    renderToStaticMarkup(
      createElement(JudgeReport, { type: "web", round: ROUND, vision: 2, scores, notes: [] }),
    )

  test("has a line for each group when the judge scored by group", () => {
    const markup = report(GROUP_IDS.map((id, index) => score(id, 500 + 50 * index)))
    for (const group of GROUPS) expect(markup).toContain(group.label)
    expect(markup).toContain("arrangement at 375, 768 and 1280")
    expect(markup).not.toContain("Composition")
  })

  test("has a line for each criterion when the judge scored by criterion", () => {
    const markup = report(CRITERION_IDS.map((id) => score(id, 600)))
    expect(markup).toContain("Composition")
    expect(markup).not.toContain(">Layout<")
  })
})

describe("what the judge said about the group an evaluator scores", () => {
  const look = groupById("look")!
  const arrangement = groupById("arrangement")!

  test("is its one line on the group when it scored by group", () => {
    const scores = [score("look", 800), score("arrangement", 700), score("look", 300, 3)]
    const lines = judgedLines(scores, AT, look, "web")
    expect(lines.map(({ line, label }) => [line.criterion, line.score, label])).toEqual([
      ["look", 800, "Look"],
    ])
  })

  test("is its line on each criterion of the group when the round was judged by criterion", () => {
    const scores = CRITERION_IDS.map((id) => score(id, 500))
    const lines = judgedLines(scores, AT, arrangement, "web")
    expect(lines.map(({ line }) => line.criterion as string)).toEqual([...arrangement.criteria])
    expect(lines.map(({ label }) => label)).toContain("Layout and alignment")
  })

  test("leaves out another vision, another condition and another round", () => {
    const scores = [
      score("look", 800, 1),
      { ...score("look", 800), condition: "baseline" as const },
      { ...score("look", 800), round: "2026-12-web-8" },
    ]
    expect(judgedLines(scores, AT, look, "web")).toEqual([])
  })

  test("has the points made under the group or under one of its criteria, the costliest first", () => {
    const notes = [
      point("contrast", 3),
      point("look", 1),
      point("motion", 2),
      point("design-system", 2),
      point("look", 1, 5),
    ]
    expect(
      judgedPoints(notes, AT, look, "web").map(({ point: row }) => [row.criterion, row.rank]),
    ).toEqual([
      ["look", 1],
      ["design-system", 2],
      ["contrast", 3],
    ])
  })
})
