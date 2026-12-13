import { describe, expect, test } from "bun:test"

import {
  agentsFor,
  BASE_AGENT_ALIASES,
  BASE_AGENTS,
  isReviewer,
  isWriter,
  RoleTask,
  ROLE_PURPOSES,
  routeFor,
  ROUTES,
  TIER_MODELS,
} from "../src/domain/route.ts"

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

describe("base agents", () => {
  test("are ten: light, default and heavy readers and writers, and default and heavy visual agents and inspectors, each on its tier's model", () => {
    expect(BASE_AGENTS.map(({ name, tier, kind, model }) => ({ name, tier, kind, model }))).toEqual(
      [
        { name: "light-reader", tier: "light", kind: "reader", model: "haiku" },
        { name: "default-reader", tier: "default", kind: "reader", model: "sonnet" },
        { name: "heavy-reader", tier: "heavy", kind: "reader", model: "opus" },
        { name: "light-writer", tier: "light", kind: "writer", model: "haiku" },
        { name: "default-writer", tier: "default", kind: "writer", model: "sonnet" },
        { name: "heavy-writer", tier: "heavy", kind: "writer", model: "opus" },
        { name: "default-visual", tier: "default", kind: "visual", model: "sonnet" },
        { name: "heavy-visual", tier: "heavy", kind: "visual", model: "opus" },
        { name: "default-inspector", tier: "default", kind: "inspector", model: "sonnet" },
        { name: "heavy-inspector", tier: "heavy", kind: "inspector", model: "opus" },
      ],
    )
    expect(TIER_MODELS).toEqual({ light: "haiku", default: "sonnet", heavy: "opus" })
  })

  test("each role names the base agent of its kind and tier, and its model is the tier's", () => {
    const expected: Record<string, string> = {
      "Explorer.map": "light-reader",
      "Explorer.lookup": "light-reader",
      "Explorer.trace": "default-reader",
      "Librarian.lookup": "light-reader",
      "Librarian.research": "default-reader",
      "Worker.operations": "light-writer",
      "Worker.validation": "light-reader",
      "Worker.mechanical": "light-writer",
      "Worker.implementation": "default-writer",
      "Worker.integration": "default-writer",
      "Worker.debugging": "default-writer",
      "Worker.visual": "default-visual",
      "Reviewer.code": "default-reader",
      "Reviewer.testing": "default-reader",
      "Reviewer.security": "default-reader",
      "Reviewer.artifact": "default-reader",
      "Reviewer.audit": "light-reader",
      "Reviewer.visual": "default-inspector",
    }
    expect(
      Object.fromEntries(ROUTES.map(({ roleTask, baseAgent }) => [roleTask, baseAgent])),
    ).toEqual(expected)
    for (const route of ROUTES) {
      expect(route.baseAgent).toBe(`${route.tier}-${route.agentKind}`)
      expect(route.model).toBe(TIER_MODELS[route.tier])
      expect(BASE_AGENTS.some(({ name }) => name === route.baseAgent)).toBe(true)
      // The heavy tier is picked per launch, never by a role's own route.
      expect(route.tier).not.toBe("heavy")
    }
    expect(BASE_AGENT_ALIASES).toEqual(
      Object.fromEntries(ROUTES.map((route) => [route.agent, route.baseAgent])),
    )
  })

  test("a route has no `kind` key, which the dispatch output reserves for a profile routing decision", () => {
    for (const route of ROUTES) expect(route).not.toHaveProperty("kind")
  })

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

  test("every role has a one-sentence purpose", () => {
    expect(Object.keys(ROLE_PURPOSES).toSorted()).toEqual([...RoleTask.literals].toSorted())
    for (const purpose of Object.values(ROLE_PURPOSES)) expect(purpose).toMatch(/^[A-Z].*\.$/)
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
