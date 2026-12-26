import { describe, expect, test } from "bun:test"

import { DEFAULT_CONFIG, type ExecutionConfig } from "@holyagent/core/domain/directive.ts"
import { recommend } from "@holyagent/core/domain/plan.ts"

import { assignment, project, running, succeeded } from "./fixtures.ts"

describe("workflow recommendation", () => {
  const on: ExecutionConfig = { workflowsAvailable: true, host: "claude" }
  /** The reasons of the two shapes: writer and review pairs, and Assignments side by side. */
  const PAIRS = "a writer and the review of its work are both ready"
  const PARALLEL = "independent Assignments can start together"
  const writer = (id: string, over = {}) =>
    assignment({ id, ownershipPaths: [`src/${id}.ts`], ...over })
  const review = (id: string, over = {}) =>
    assignment({ id, roleTask: "Reviewer.code", ownershipPaths: [], ...over })
  const plan = (rows: Parameters<typeof project>[0], config: ExecutionConfig = on) =>
    recommend(project(rows), config)

  test("nothing ready recommends nothing", () => {
    expect(plan([])).toBeUndefined()
    expect(plan([running()])).toBeUndefined()
  })

  test("a ready writer with the review of its work is a writer-then-review pair", () => {
    const pair = [writer("w"), review("r", { independentFrom: ["w"] })]
    expect(plan(pair)).toMatchObject({
      action: "workflow",
      assignmentIds: ["w", "r"],
      fallback: { assignmentIds: ["w"], afterwards: ["r"] },
      reason: PAIRS,
    })
  })

  test("a workflow comes with the direct-subagent fallback for the same work", () => {
    expect(plan([review("r1"), review("r2")])).toMatchObject({
      fallback: { assignmentIds: ["r1", "r2"], afterwards: [] },
    })
    // The reviews of pairs wait for their writers, so the fallback launches them after.
    const rows = [
      writer("w1"),
      writer("w2"),
      review("r1", { independentFrom: ["w1"] }),
      review("r2", { independentFrom: ["w2"] }),
    ]
    expect(plan(rows)).toMatchObject({
      assignmentIds: ["w1", "r1", "w2", "r2"],
      fallback: { assignmentIds: ["w1", "w2"], afterwards: ["r1", "r2"] },
    })
  })

  test("several writers with their reviews are pairs in turn, unless their paths collide", () => {
    const rows = [
      writer("w1"),
      writer("w2"),
      review("r2", { independentFrom: ["w2"] }),
      review("r1", { independentFrom: ["w1"] }),
    ]
    expect(plan(rows)).toMatchObject({
      assignmentIds: ["w1", "r1", "w2", "r2"],
      fallback: { afterwards: ["r1", "r2"] },
    })
    const colliding = [
      writer("w1"),
      writer("w2", { ownershipPaths: ["src/w1.ts"] }),
      ...rows.slice(2),
    ]
    expect(plan(colliding)).toMatchObject({ assignmentIds: ["w1", "r1"] })
  })

  test("a review that depends on the writer waits for its acceptance and is not paired", () => {
    const rows = [writer("w"), review("r", { dependencies: ["w"], independentFrom: ["w"] })]
    expect(plan(rows)).toMatchObject({
      action: "subagent",
      assignmentIds: ["w"],
    })
  })

  test("a review waits for any unfinished work it names, and is not paired with just one of them", () => {
    const rows = [writer("w"), writer("other"), review("r", { independentFrom: ["w", "other"] })]
    expect(plan(rows)).toMatchObject({ reason: PARALLEL, assignmentIds: ["w", "other"] })
    expect(plan(rows, DEFAULT_CONFIG)).toMatchObject({ action: "subagent" })
    const finished = succeeded({ id: "other" }, 1)
    expect(
      plan([writer("w"), finished, review("r", { independentFrom: ["w", "other"] })]),
    ).toMatchObject({ reason: PAIRS, assignmentIds: ["w", "r"] })
  })

  test("a review of work still running starts after it finishes, not before", () => {
    const rows = [running({ id: "w", ownershipPaths: ["src/w.ts"] })]
    const check = review("r", { independentFrom: ["w"] })
    expect(plan([...rows, check])).toBeUndefined()
    expect(plan([succeeded({ id: "w" }), check])).toMatchObject({
      action: "subagent",
      assignmentIds: ["r"],
    })
  })

  test("independent reviews run side by side; dependent ones do not", () => {
    expect(plan([review("r1"), review("r2")])).toMatchObject({
      reason: PARALLEL,
      assignmentIds: ["r1", "r2"],
    })
    expect(plan([review("r1"), review("r2", { dependencies: ["r1"] })])).toMatchObject({
      action: "subagent",
      assignmentIds: ["r1"],
    })
  })

  test("writers whose paths overlap are not run together", () => {
    const rows = [
      writer("a", { ownershipPaths: ["src"] }),
      writer("b", { ownershipPaths: ["src/b.ts"] }),
    ]
    expect(plan(rows)).toMatchObject({ assignmentIds: ["a"] })
  })

  test("Assignments that cannot start now are left out", () => {
    const blockedByDependency = review("r1", { dependencies: ["assignment-dep"] })
    const dep = succeeded({ id: "assignment-dep" })
    expect(plan([blockedByDependency, review("r2"), dep])).toMatchObject({
      assignmentIds: ["r2"],
    })
    const accepted = succeeded({ id: "assignment-dep" }, 1)
    expect(plan([blockedByDependency, review("r2"), accepted])).toMatchObject({
      assignmentIds: ["r1", "r2"],
    })
    const holder = running({ id: "assignment-holder", ownershipPaths: ["src/w.ts"] })
    expect(plan([writer("w"), holder])).toBeUndefined()
  })

  test("without workflows the same sets are plain subagent work", () => {
    expect(plan([review("r1"), review("r2")], DEFAULT_CONFIG)).toMatchObject({
      action: "subagent",
      assignmentIds: ["r1", "r2"],
      reason: "the Workflow tool is disabled or unavailable",
    })
  })

  test("a single startable Assignment takes the direct path", () => {
    const row = writer("w", { followUpOf: "assignment-old" })
    expect(plan([row])).toMatchObject({ action: "subagent", assignmentIds: ["w"] })
    expect(plan([row], DEFAULT_CONFIG)).toMatchObject({
      action: "subagent",
      assignmentIds: ["w"],
    })
    const blocker = running({ id: "assignment-holder", ownershipPaths: ["src/w.ts"] })
    expect(plan([row, blocker])).toBeUndefined()
  })
})
