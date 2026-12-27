import { describe, expect, test } from "bun:test"

import { EVALUATE_ORDER, resumeAt, visionEntries } from "../src/components/evaluate/model.ts"
import { progressOf, scoredGroups, statusKey, statusOf } from "../src/shared/evaluation.ts"
import type { ScoreRow, StatusRow } from "../src/shared/evaluation.ts"
import { HUMAN_GROUP_IDS } from "../src/shared/groups.ts"

const WHO = "39467981"
const row = (
  vision: number,
  criterion: string,
  versus?: "worse" | "equal" | "better",
  condition = "holyagent",
): ScoreRow => ({
  id: `${WHO}:r:${condition}:${vision}:${criterion}`,
  evaluator: WHO,
  writer: "davidbasilefilho",
  round: "r",
  condition,
  runId: `${condition}-web-r1`,
  vision,
  criterion,
  score: 600,
  ...(versus === undefined ? {} : { versus }),
  updatedAt: 1,
})

describe("the queue of visions to evaluate", () => {
  test("lists only HolyAgent's five visions: the baseline is opened beside them, never scored", () => {
    expect(EVALUATE_ORDER).toEqual(["holyagent"])
    const entries = visionEntries([], [], WHO, "r")
    expect(entries.map((entry) => `${entry.condition}:${entry.vision}`)).toEqual([
      "holyagent:1",
      "holyagent:2",
      "holyagent:3",
      "holyagent:4",
      "holyagent:5",
    ])
  })
})

describe("how far a vision is", () => {
  test("is evaluated at four groups, in progress before, to evaluate at none", () => {
    const some = progressOf(scoredGroups([row(1, "look", "equal"), row(1, "arrangement", "equal")]))
    expect(some).toMatchObject({ next: 2, complete: false })
    expect(statusOf(some, undefined)).toBe("in-progress")
    expect(statusOf(progressOf([]), undefined)).toBe("todo")
    expect(statusOf(progressOf(HUMAN_GROUP_IDS), undefined)).toBe("done")
    expect(statusOf(progressOf(HUMAN_GROUP_IDS), "revisit")).toBe("revisit")
  })

  test("a score saved under the Brief is ignored, so it neither completes nor holds back a vision", () => {
    const brief = row(1, "brief", "better")
    expect(scoredGroups([brief])).toEqual([])
    expect(progressOf(scoredGroups([row(1, "look", "equal"), brief]))).toMatchObject({
      next: 1,
      complete: false,
    })
    const entries = visionEntries(
      [...HUMAN_GROUP_IDS.map((id) => row(1, id, "equal")), brief],
      [],
      WHO,
      "r",
    )
    expect(entries.find((entry) => entry.vision === 1)?.status).toBe("done")
  })
})

describe("where the control that opens an evaluation takes an evaluator", () => {
  const entriesOf = (rows: ReadonlyArray<ScoreRow>) => visionEntries(rows, [], WHO, "r")
  const finished = (vision: number) => HUMAN_GROUP_IDS.map((group) => row(vision, group, "equal"))

  test("continues at the vision in progress, even when an earlier one is still to evaluate", () => {
    const rows = [...finished(1), row(3, "look", "equal"), row(3, "arrangement", "equal")]
    expect(resumeAt(entriesOf(rows))).toEqual({ vision: 3, state: "continue" })
  })

  test("returns to a vision marked to revisit once nothing else is open", () => {
    const rows = [1, 2, 3, 4, 5].flatMap(finished)
    const revisit: StatusRow = {
      id: statusKey(WHO, "r", "holyagent", 4),
      evaluator: WHO,
      round: "r",
      condition: "holyagent",
      runId: "holyagent-web-r1",
      vision: 4,
      status: "revisit",
      updatedAt: 1,
    }
    expect(resumeAt(visionEntries(rows, [revisit], WHO, "r"))).toEqual({
      vision: 4,
      state: "continue",
    })
  })
})
