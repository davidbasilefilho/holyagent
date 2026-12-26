import { describe, expect, test } from "bun:test"

import {
  agentsFor,
  BASE_AGENTS,
  isAgentFor,
  isReviewer,
  isWriter,
  RoleTask,
  routeFor,
  ROUTES,
} from "@holyagent/core/domain/route.ts"

describe("route table", () => {
  test("has the 18 role tasks, each routed under its own id and kebab agent name", () => {
    expect(ROUTES).toHaveLength(18)
    for (const route of ROUTES) {
      expect<string>(route.roleTask).toBe(`${route.role}.${route.task}`)
      expect(route.agent).toBe(`${route.role}-${route.task}`.toLowerCase())
    }
    expect(ROUTES.map((route) => route.roleTask)).toEqual([...RoleTask.literals])
  })

  test("only workers write, and every Reviewer reviews", () => {
    for (const route of ROUTES) {
      expect(isWriter(route.roleTask)).toBe(route.mutability === "ScopedWrite")
      expect(isReviewer(route.roleTask)).toBe(route.role === "Reviewer")
      if (route.role !== "Worker") expect(isWriter(route.roleTask)).toBe(false)
    }
  })
})

describe("base agents", () => {
  test("each role runs on a base agent of the kind its work needs", () => {
    for (const route of ROUTES) {
      const inspects = route.task === "visual"
      const writes = route.mutability === "ScopedWrite"
      expect(route.agentKind, route.roleTask).toBe(
        inspects ? (writes ? "visual" : "inspector") : writes ? "writer" : "reader",
      )
      expect(BASE_AGENTS.find(({ name }) => name === route.baseAgent)?.kind).toBe(route.agentKind)
    }
  })

  test("an Assignment may launch as any base agent of its kind, and a screen one only as their screen forms", () => {
    const names = (kind: string) =>
      BASE_AGENTS.filter((agent) => agent.kind === kind).map(({ name }) => name)
    // A reviewer is never launched as a writer, nor a read-only visual role as an agent that can
    // edit or run commands.
    for (const [role, kind] of [
      ["Worker.debugging", "writer"],
      ["Reviewer.code", "reader"],
      ["Worker.visual", "visual"],
      ["Reviewer.visual", "inspector"],
    ] as const) {
      expect(agentsFor(routeFor(role), undefined)).toEqual(names(kind))
      expect(agentsFor(routeFor(role), true).toSorted()).toEqual(
        names(kind)
          .flatMap((name) => [`${name}-screen`, `${name}-headless-screen`])
          .toSorted(),
      )
    }
  })

  test("the role name an agent had before still counts as its Assignment's agent", () => {
    const route = routeFor("Worker.implementation")
    expect(isAgentFor(route, undefined, "worker-implementation")).toBe(true)
    expect(isAgentFor(route, true, "worker-implementation-screen")).toBe(true)
    expect(isAgentFor(route, true, "worker-implementation")).toBe(false)
    expect(isAgentFor(route, undefined, "worker-debugging")).toBe(false)
    expect(isAgentFor(route, undefined, "reviewer-code")).toBe(false)
  })
})
