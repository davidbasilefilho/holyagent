import { describe, expect, test } from "bun:test"

import { isReviewer, isWriter, RoleTask, routeFor, ROUTES } from "../src/domain/route.ts"

describe("route table", () => {
  test("has the 18 role tasks, each routed under its own id and kebab agent name", () => {
    expect(ROUTES).toHaveLength(18)
    for (const route of ROUTES) {
      expect<string>(route.roleTask).toBe(`${route.role}.${route.task}`)
      expect(route.agent).toBe(`${route.role}-${route.task}`.toLowerCase())
    }
    expect(ROUTES.map((route) => route.roleTask)).toEqual([...RoleTask.literals])
  })

  test("pins model, effort, mutability and independence", () => {
    expect(routeFor("Worker.implementation")).toMatchObject({
      agent: "worker-implementation",
      model: "sonnet",
      effort: "xhigh",
      mutability: "ScopedWrite",
      independence: "DisjointWrites",
    })
    expect(routeFor("Explorer.map")).toMatchObject({ model: "haiku", effort: "xhigh" })
    expect(routeFor("Reviewer.testing")).toMatchObject({
      model: "sonnet",
      effort: "xhigh",
      independence: "IndependentReview",
    })
    expect(routeFor("Worker.validation").mutability).toBe("ReadOnly")
  })

  test("the light roles run haiku and every other role sonnet, all at xhigh, never below medium", () => {
    for (const roleTask of ["Worker.operations", "Worker.validation", "Worker.mechanical"] as const)
      expect(routeFor(roleTask)).toMatchObject({ model: "haiku", effort: "xhigh" })
    for (const roleTask of [
      "Worker.integration",
      "Worker.implementation",
      "Worker.debugging",
      "Worker.visual",
    ] as const)
      expect(routeFor(roleTask)).toMatchObject({ model: "sonnet", effort: "xhigh" })
  })

  test("Reviewer.artifact runs on sonnet at xhigh, Reviewer.audit stays on haiku", () => {
    expect(routeFor("Reviewer.artifact")).toMatchObject({ model: "sonnet", effort: "xhigh" })
    expect(routeFor("Reviewer.audit")).toMatchObject({ model: "haiku", effort: "xhigh" })
  })

  test("only workers write, and every Reviewer reviews", () => {
    for (const route of ROUTES) {
      expect(isWriter(route.roleTask)).toBe(route.mutability === "ScopedWrite")
      expect(isReviewer(route.roleTask)).toBe(route.role === "Reviewer")
      if (route.role !== "Worker") expect(isWriter(route.roleTask)).toBe(false)
    }
  })
})
