import { describe, expect, test } from "bun:test"

import {
  EVALUATE_ORDER,
  groupsScored,
  holdGroup,
  nextOpen,
  resumeAt,
  visionEntries,
} from "../src/components/evaluate/model.ts"
import { resumeLabel } from "../src/components/evaluate/start.tsx"
import {
  mayScore,
  progressOf,
  scoredGroups,
  statusKey,
  statusOf,
} from "../src/shared/evaluation.ts"
import type { ScoreRow, StatusRow } from "../src/shared/evaluation.ts"
import { GROUP_IDS, HUMAN_GROUP_IDS } from "../src/shared/groups.ts"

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

  test("a score a person once gave a baseline vision adds nothing to the queue", () => {
    const entries = visionEntries([row(1, "look", "equal", "baseline")], [], WHO, "r")
    expect(entries.every((entry) => entry.progress.scored.size === 0)).toBe(true)
  })

  test("counts the groups scored in a round out of all its visions' groups, and no other round's", () => {
    const scores = [
      ...HUMAN_GROUP_IDS.map((group) => row(1, group, "equal")),
      row(2, "look", "equal"),
      { ...row(3, "look", "equal"), round: "another" },
    ]
    expect(groupsScored(visionEntries(scores, [], WHO, "r"))).toEqual({
      scored: HUMAN_GROUP_IDS.length + 1,
      total: 5 * HUMAN_GROUP_IDS.length,
    })
  })

  test("goes on to the next vision still to evaluate", () => {
    const done = GROUP_IDS.map((group) => row(1, group, "equal"))
    const entries = visionEntries(done, [], WHO, "r")
    expect(entries[0]?.status).toBe("done")
    expect(nextOpen(entries, "holyagent", 1)?.vision).toBe(2)
  })
})

describe("how far a vision is", () => {
  test("a group counts once it has its stars and its comparison with the baseline", () => {
    expect(scoredGroups([row(1, "look"), row(1, "arrangement", "better")])).toEqual(["arrangement"])
  })

  test("a criterion score saved before groups counts for nothing", () => {
    expect(scoredGroups([row(1, "motion", "equal")])).toEqual([])
  })

  test("is evaluated at four groups, in progress before, to evaluate at none", () => {
    const some = progressOf(scoredGroups([row(1, "look", "equal"), row(1, "arrangement", "equal")]))
    expect(some).toMatchObject({ next: 2, complete: false })
    expect(statusOf(some, undefined)).toBe("in-progress")
    expect(statusOf(progressOf([]), undefined)).toBe("todo")
    expect(statusOf(progressOf(HUMAN_GROUP_IDS), undefined)).toBe("done")
    expect(statusOf(progressOf(HUMAN_GROUP_IDS), "revisit")).toBe("revisit")
  })

  test("a person's four groups complete a vision, with no score under the Brief", () => {
    const four = HUMAN_GROUP_IDS.map((id) => row(1, id, "equal"))
    expect(progressOf(scoredGroups(four))).toMatchObject({ next: 4, complete: true })
    expect(progressOf(scoredGroups(four.slice(0, 3)))).toMatchObject({ next: 3, complete: false })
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

  test("a group may be scored only after the ones before it", () => {
    expect(mayScore("look", new Set())).toBe(true)
    expect(mayScore("arrangement", new Set())).toBe(false)
    expect(mayScore("arrangement", new Set(["look"]))).toBe(true)
    expect(mayScore("motion", new Set(GROUP_IDS))).toBe(false)
  })
})

describe("scoring a group", () => {
  test("names the group in the address when it does not, so the score leaves the evaluator on it", () => {
    expect(holdGroup(undefined, "look")).toEqual({ group: "look" })
    expect(holdGroup("arrangement", "look")).toEqual({ group: "look" })
  })

  test("adds nothing when the address already names the group", () => {
    expect(holdGroup("look", "look")).toBeUndefined()
  })
})

describe("where the control that opens an evaluation takes an evaluator", () => {
  const entriesOf = (rows: ReadonlyArray<ScoreRow>) => visionEntries(rows, [], WHO, "r")
  const finished = (vision: number) => HUMAN_GROUP_IDS.map((group) => row(vision, group, "equal"))

  test("starts at the first vision when nothing is scored, and for anyone with no queue", () => {
    expect(resumeAt(entriesOf([]))).toEqual({ vision: 1, state: "start" })
    expect(resumeAt([])).toEqual({ vision: 1, state: "start" })
  })

  test("continues at the vision in progress, even when an earlier one is still to evaluate", () => {
    const rows = [...finished(1), row(3, "look", "equal"), row(3, "arrangement", "equal")]
    expect(resumeAt(entriesOf(rows))).toEqual({ vision: 3, state: "continue" })
  })

  test("continues at the first vision still to evaluate after the finished ones", () => {
    expect(resumeAt(entriesOf([...finished(1), ...finished(2)]))).toEqual({
      vision: 3,
      state: "continue",
    })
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

  test("opens an evaluation finished throughout at its first vision to review", () => {
    expect(resumeAt(entriesOf([1, 2, 3, 4, 5].flatMap(finished)))).toEqual({
      vision: 1,
      state: "review",
    })
  })

  test("says what it does for each place, with the vision to continue at", () => {
    expect(resumeLabel({ vision: 1, state: "start" })).toBe("Evaluate")
    expect(resumeLabel({ vision: 3, state: "continue" })).toBe("Continue at vision 3")
    expect(resumeLabel({ vision: 1, state: "review" })).toBe("Review evaluation")
  })
})
