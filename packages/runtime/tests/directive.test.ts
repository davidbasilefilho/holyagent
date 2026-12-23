import { describe, expect, test } from "bun:test"

import {
  DEFAULT_CONFIG,
  directiveFor,
  type ExecutionConfig,
} from "@holyagent/core/domain/directive.ts"
import { recommend } from "@holyagent/core/domain/plan.ts"

import { assignment, project, running, succeeded } from "./fixtures.ts"

const directive = (over = {}, config: ExecutionConfig = DEFAULT_CONFIG) =>
  directiveFor(assignment({ id: "assignment-new", ...over }), config)

describe("execution directive", () => {
  test("names the route's agent, model and effort of a new specialist", () => {
    expect(directive()).toEqual({
      agent: "worker-implementation",
      model: "opus",
      effort: "low",
    })
  })
})

describe("workflow recommendation", () => {
  const on: ExecutionConfig = { workflowsAvailable: true, host: "claude" }
  /** The reasons of the two shapes: writer and review pairs, and Assignments side by side. */
  const PAIRS = "a writer and the review of its work are both ready"
  const PARALLEL = "independent Assignments can start together"
  const writer = (id: string, over = {}) =>
    assignment({ id, ownershipPaths: [`src/${id}.ts`], ...over })
  const review = (id: string, over = {}) =>
    assignment({ id, roleTask: "Reviewer.code", ownershipPaths: [], ...over })
  const validation = (id: string, over = {}) =>
    assignment({ id, roleTask: "Worker.validation", ownershipPaths: [], ...over })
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

  test("two independent Assignments can use a workflow but a single ready one launches directly", () => {
    expect(plan([validation("v1"), validation("v2")])).toMatchObject({
      action: "workflow",
      reason: PARALLEL,
      assignmentIds: ["v1", "v2"],
      fallback: { assignmentIds: ["v1", "v2"], afterwards: [] },
    })
    expect(plan([writer("w"), validation("v")])).toMatchObject({ reason: PARALLEL })
    expect(plan([validation("v1"), validation("v2", { dependencies: ["v1"] })])).toMatchObject({
      action: "subagent",
      assignmentIds: ["v1"],
    })
  })

  test("work that follows up on an earlier Assignment is planned like any other", () => {
    const follow = writer("w2", { followUpOf: "assignment-old" })
    expect(plan([writer("w1"), follow, writer("w3")])).toMatchObject({
      action: "workflow",
      assignmentIds: ["w1", "w2", "w3"],
    })
    expect(plan([writer("w1"), follow], DEFAULT_CONFIG)).toMatchObject({
      action: "subagent",
      assignmentIds: ["w1", "w2"],
    })
    expect(plan([writer("w1"), follow])).not.toHaveProperty("continues")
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

describe("workflow recommendation under the pi host", () => {
  const pi: ExecutionConfig = { workflowsAvailable: true, host: "pi" }
  const reviews = [
    assignment({ id: "r1", roleTask: "Reviewer.code", ownershipPaths: [] }),
    assignment({ id: "r2", roleTask: "Reviewer.security", ownershipPaths: [] }),
  ]

  test("without workflows the direct subagents are named by pi's workflow tool", () => {
    expect(recommend(project(reviews), { ...pi, workflowsAvailable: false })).toEqual({
      action: "subagent",
      assignmentIds: ["r1", "r2"],
      reason: "the subagent_workflow tool is disabled or unavailable",
    })
  })
})
