import { describe, expect, test } from "bun:test"

import {
  agentsFor,
  BASE_AGENTS,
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
  test("a reader is a role that writes nothing, a writer one that writes, a visual one that writes and inspects renders, and an inspector one that only inspects them", () => {
    for (const route of ROUTES) {
      const inspects = route.capabilities.includes("VisualInspection")
      const writes = route.mutability === "ScopedWrite"
      expect(route.agentKind).toBe(
        inspects ? (writes ? "visual" : "inspector") : writes ? "writer" : "reader",
      )
    }
    expect(routeFor("Worker.visual").agentKind).toBe("visual")
    expect(routeFor("Reviewer.visual").agentKind).toBe("inspector")
  })

  test("an Assignment may launch as its role's own name or any base agent of its kind, and a screen one only as its screen forms", () => {
    const names = (kind: string) =>
      BASE_AGENTS.filter((agent) => agent.kind === kind).map(({ name }) => name)
    expect(agentsFor(routeFor("Worker.debugging"), undefined)).toEqual([
      "worker-debugging",
      ...names("writer"),
    ])
    expect(agentsFor(routeFor("Reviewer.code"), false)).toEqual([
      "reviewer-code",
      ...names("reader"),
    ])
    expect(agentsFor(routeFor("Worker.visual"), undefined)).toEqual([
      "worker-visual",
      ...names("visual"),
    ])
    // A read-only visual role is offered the inspectors only, never an agent that can edit or run
    // commands.
    expect(agentsFor(routeFor("Reviewer.visual"), undefined)).toEqual([
      "reviewer-visual",
      "default-inspector",
      "heavy-inspector",
    ])
    expect(agentsFor(routeFor("Reviewer.visual"), undefined)).not.toContain("default-visual")
    expect(agentsFor(routeFor("Reviewer.visual"), undefined)).not.toContain("heavy-visual")
    // A reviewer is never launched as a writer, nor a writer as a reader.
    expect(agentsFor(routeFor("Reviewer.code"), undefined)).not.toContain("default-writer")
    expect(agentsFor(routeFor("Worker.implementation"), undefined)).not.toContain("heavy-reader")
    expect(agentsFor(routeFor("Worker.implementation"), true)).toEqual([
      "worker-implementation-screen",
      "worker-implementation-headless-screen",
    ])
  })
})
