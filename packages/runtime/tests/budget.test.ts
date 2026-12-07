import { describe, expect, test } from "bun:test"

import {
  budgetBlock,
  heavySlots,
  type MachineReading,
  writerBudget,
} from "@holyagent/core/domain/budget.ts"

import { DEFAULT_CONFIG } from "../src/domain/directive.ts"
import { dispatch } from "../src/domain/lifecycle.ts"
import { assignment, NOW, ok, project, refused, running } from "./fixtures.ts"

const GIB = 1024 ** 3
const reading = (over: Partial<MachineReading> = {}): MachineReading => ({
  cores: 4,
  freeMemoryBytes: 8 * GIB,
  loadAverage: 0.5,
  heavyChecks: 0,
  ...over,
})

describe("writer budget", () => {
  test("is half the cores on an idle machine", () => {
    expect(writerBudget(reading())).toMatchObject({ writers: 2, limit: "cores" })
    expect(writerBudget(reading({ cores: 16, freeMemoryBytes: 64 * GIB })).writers).toBe(8)
    expect(writerBudget(reading({ cores: 2 })).writers).toBe(1)
  })

  test("falls with free memory, at 1.5 GiB a writer", () => {
    expect(writerBudget(reading({ cores: 16, freeMemoryBytes: 4 * GIB }))).toMatchObject({
      writers: 2,
      limit: "memory",
    })
  })

  test("falls with the load average, which counts what other programs use", () => {
    expect(writerBudget(reading({ cores: 16, loadAverage: 14.5 }))).toMatchObject({
      writers: 1,
      limit: "load",
    })
    expect(
      writerBudget(reading({ cores: 16, freeMemoryBytes: 64 * GIB, loadAverage: 10 })),
    ).toMatchObject({
      writers: 6,
      limit: "load",
    })
  })

  test("falls with the heavy checks under the lease", () => {
    expect(writerBudget(reading({ cores: 8, freeMemoryBytes: 64 * GIB }))).toMatchObject({
      writers: 4,
    })
    expect(
      writerBudget(reading({ cores: 8, freeMemoryBytes: 64 * GIB, heavyChecks: 2 })),
    ).toMatchObject({ writers: 3, limit: "cores" })
  })

  test("is never below one, so work progresses on a starved machine", () => {
    expect(
      writerBudget(reading({ cores: 1, freeMemoryBytes: 0, loadAverage: 9, heavyChecks: 3 }))
        .writers,
    ).toBe(1)
  })

  test("heavy checks run one at a time on a 4-core machine and scale with cores and memory", () => {
    expect(heavySlots(reading())).toBe(1)
    expect(heavySlots(reading({ cores: 16, freeMemoryBytes: 64 * GIB }))).toBe(4)
    expect(heavySlots(reading({ cores: 16, freeMemoryBytes: 4 * GIB }))).toBe(2)
    expect(heavySlots(reading({ cores: 1, freeMemoryBytes: 0 }))).toBe(1)
  })
})

describe("dispatch over the budget", () => {
  const local = (id: string) =>
    running({
      id,
      ownershipPaths: [`src/${id}.ts`],
      specialist: {
        agentId: id,
        model: "sonnet",
        effort: "high",
        startedAt: NOW,
        workTree: "tree",
      },
    })
  const budget = (over: Partial<MachineReading> = {}) => writerBudget(reading(over))
  const start = (rows: Parameters<typeof project>[0], over: Partial<MachineReading> = {}) =>
    dispatch(project(rows), [], "assignment-a", NOW, DEFAULT_CONFIG, "tree", {
      budget: budget(over),
    })

  test("a writer that fits starts", () => {
    expect(ok(start([assignment(), local("assignment-b")])).assignment.state).toBe("Running")
  })

  test("a writer over the budget is refused, says why and what to wait for, and stays Ready", () => {
    const rows = [assignment(), local("assignment-b"), local("assignment-c")]
    const error = refused(start(rows))
    expect(error).toMatchObject({ _tag: "OverBudget", running: 2, writers: 2, limit: "cores" })
    expect(error.message).toContain("stays Ready")
    expect(error.message).toContain("4 cores")
    expect(error.message).toContain("a Running writer to close")
    // A refusal changes nothing: the Assignment is the same Ready one in the project.
    expect(rows[0]?.state).toBe("Ready")
  })

  test("names the heavy check to wait for when one holds cores", () => {
    const error = refused(
      start([assignment(), local("assignment-b")], { heavyChecks: 1, cores: 4 }),
    )
    expect(error.message).toContain("a heavy check to finish")
  })

  test("a lone dispatch always starts, however busy the machine", () => {
    const busy = { cores: 1, freeMemoryBytes: 0, loadAverage: 9, heavyChecks: 2 }
    expect(ok(start([assignment()], busy)).assignment.state).toBe("Running")
  })

  test("a reviewer is never held back, and writers of another machine do not count", () => {
    const review = assignment({ roleTask: "Reviewer.code", ownershipPaths: [] })
    expect(ok(start([review, local("assignment-b"), local("assignment-c")])).assignment.state).toBe(
      "Running",
    )
    const remote = (id: string) => running({ id, ownershipPaths: [`src/${id}.ts`] })
    expect(
      ok(start([assignment(), remote("assignment-b"), remote("assignment-c")])).assignment.state,
    ).toBe("Running")
  })

  test("the budget does not decide where nothing is given", () => {
    const rows = [assignment(), local("assignment-b"), local("assignment-c")]
    expect(
      budgetBlock(project(rows), assignment(), budget({ cores: 64, freeMemoryBytes: 999 * GIB })),
    ).toBeUndefined()
  })
})
