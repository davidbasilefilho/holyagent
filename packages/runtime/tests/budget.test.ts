import { describe, expect, test } from "bun:test"

import {
  budgetBlock,
  heavySlots,
  type MachineReading,
  RAMP_MS,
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

  test("a measured reading allows more writers than cores when idle, bounded by memory and two per core", () => {
    // Writers mostly wait on the model: an idle 4-core machine takes 8, the old rule allowed 2.
    expect(writerBudget(reading({ busyCores: 0.4, freeMemoryBytes: 64 * GIB }))).toMatchObject({
      writers: 8,
      limit: "cores",
    })
    expect(
      writerBudget(reading({ cores: 16, freeMemoryBytes: 64 * GIB, busyCores: 0 })).writers,
    ).toBe(32)
    // Free memory bounds it at 1.5 GiB a writer.
    expect(writerBudget(reading({ busyCores: 0, freeMemoryBytes: 6 * GIB }))).toMatchObject({
      writers: 4,
      limit: "memory",
    })
    expect(
      writerBudget(reading({ cores: 16, freeMemoryBytes: 4 * GIB, busyCores: 0 })),
    ).toMatchObject({ writers: 2, limit: "memory" })
    // The one-minute average no longer decides when the sample is there.
    expect(writerBudget(reading({ loadAverage: 14.1, busyCores: 0.4 })).writers).toBe(5)
  })

  test("without a measured reading (no CPU times, as on Windows) the older rule holds", () => {
    // No load average and no sample: half the cores, as before.
    expect(writerBudget(reading({ loadAverage: 0 }))).toMatchObject({ writers: 2, limit: "cores" })
    expect(writerBudget(reading({ cores: 16, loadAverage: 14.5 }))).toMatchObject({
      writers: 1,
      limit: "load",
    })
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

  /** A writer that started `ago` ms before the reading was taken. */
  const startedAgo = (id: string, ago: number) =>
    running({
      id,
      ownershipPaths: [`src/${id}.ts`],
      specialist: {
        agentId: id,
        model: "sonnet",
        effort: "high",
        startedAt: new Date(TAKEN - ago).toISOString(),
        workTree: "tree",
      },
    })
  const TAKEN = Date.parse(NOW) + 3_600_000
  const OLD = 10 * RAMP_MS
  const measured = (over: Partial<MachineReading> = {}) =>
    budget({ takenAt: TAKEN, busyCores: 0.4, ...over })
  const startMeasured = (rows: Parameters<typeof project>[0], over: Partial<MachineReading> = {}) =>
    dispatch(project(rows), [], "assignment-a", NOW, DEFAULT_CONFIG, "tree", {
      budget: measured(over),
    })

  test("a light task starts on a mostly idle machine although half the cores are already taken by writers", () => {
    const rows = [assignment(), startedAgo("assignment-b", OLD), startedAgo("assignment-c", OLD)]
    // The load average still shows the last minute's tests; the sample shows the machine is idle.
    expect(ok(startMeasured(rows, { loadAverage: 14.1 })).assignment.state).toBe("Running")
    // The flat rule of the older readings refused this: 2 writers on 4 cores.
    expect(refused(start(rows, { loadAverage: 14.1 }))).toMatchObject({ _tag: "OverBudget" })
  })

  test("is refused when the sample shows too few idle cores, and says what was measured", () => {
    const rows = [assignment(), startedAgo("assignment-b", OLD)]
    const error = refused(startMeasured(rows, { busyCores: 3.6 }))
    expect(error).toMatchObject({ _tag: "OverBudget", running: 1, writers: 1, limit: "load" })
    expect(error.message).toContain("3.6 cores busy")
    expect(error.message).toContain("a core to free up")
    // Exactly one idle core is enough for one more.
    expect(ok(startMeasured(rows, { busyCores: 3 })).assignment.state).toBe("Running")
  })

  test("holds back cores for writers that have only just started, until their load shows", () => {
    const fresh = (count: number, ago: number) =>
      Array.from({ length: count }, (_, index) => startedAgo(`assignment-${index + 1}`, ago))
    const roomy = { cores: 8, freeMemoryBytes: 64 * GIB, busyCores: 5 }
    // 3 idle cores, 4 fresh writers hold 2: 1 is left, enough.
    expect(ok(startMeasured([assignment(), ...fresh(4, 5_000)], roomy)).assignment.state).toBe(
      "Running",
    )
    // 5 fresh writers hold 2.5: 0.5 is left, not enough.
    const error = refused(startMeasured([assignment(), ...fresh(5, 5_000)], roomy))
    expect(error).toMatchObject({ limit: "load", running: 5 })
    expect(error.message).toContain("5 writers started in the last minute holding 2.5 cores")
    // The same 5 writers an hour in are in the sample already: nothing is held back for them.
    expect(ok(startMeasured([assignment(), ...fresh(5, OLD)], roomy)).assignment.state).toBe(
      "Running",
    )
    // Without the time of the reading no writer counts as just started.
    const untimed = writerBudget(reading(roomy))
    expect(
      ok(
        dispatch(
          project([assignment(), ...fresh(5, 5_000)]),
          [],
          "assignment-a",
          NOW,
          DEFAULT_CONFIG,
          "tree",
          { budget: untimed },
        ),
      ).assignment.state,
    ).toBe("Running")
  })

  test("a 4-core container with about 15 GiB free and under one core busy takes a fifth writer", () => {
    const container = { freeMemoryBytes: 15 * GIB, busyCores: 0.1 }
    expect(measured(container).writers).toBeGreaterThanOrEqual(5)
    const four = ["b", "c", "d", "e"].map((name) => startedAgo(`assignment-${name}`, 5_000))
    expect(ok(startMeasured([assignment(), ...four], container)).assignment.state).toBe("Running")
  })

  test("the writers' cap of two per core and the free memory still hold on a measured reading", () => {
    const rows = (count: number) => [
      assignment(),
      ...Array.from({ length: count }, (_, index) => startedAgo(`assignment-w${index}`, OLD)),
    ]
    const cores = refused(startMeasured(rows(8), { busyCores: 0, freeMemoryBytes: 64 * GIB }))
    expect(cores).toMatchObject({ limit: "cores", running: 8, writers: 8 })
    expect(cores.message).toContain("at most 2 writers per core")
    expect(
      ok(startMeasured(rows(7), { busyCores: 0, freeMemoryBytes: 64 * GIB })).assignment.state,
    ).toBe("Running")
    // 6 GiB carries 4 writers at 1.5 GiB each.
    expect(
      refused(startMeasured(rows(4), { busyCores: 0, freeMemoryBytes: 6 * GIB })),
    ).toMatchObject({
      limit: "memory",
      running: 4,
      writers: 4,
    })
  })

  test("a busy machine refuses through budgetBlock although the budget has room", () => {
    const rows = [
      assignment(),
      ...["b", "c", "d"].map((name) => startedAgo(`assignment-${name}`, OLD)),
    ]
    const busy = { freeMemoryBytes: 64 * GIB, busyCores: 3.5 }
    expect(measured(busy).writers).toBe(8)
    const error = refused(startMeasured(rows, busy))
    expect(error).toMatchObject({ _tag: "OverBudget", limit: "load", running: 3, writers: 3 })
    expect(error.message).toContain("3.5 cores busy")
    // The same writers on an idle machine leave room.
    expect(ok(startMeasured(rows, { ...busy, busyCores: 0.1 })).assignment.state).toBe("Running")
  })

  test("the root's direct work does not count as a Running writer", () => {
    const direct = (id: string) =>
      running({
        id,
        ownershipPaths: [`src/${id}.ts`],
        specialist: {
          direct: true,
          model: "sonnet",
          effort: "high",
          startedAt: NOW,
          workTree: "tree",
        },
      })
    // Two writers fill the unmeasured budget of 2; direct work beside one of them does not.
    expect(
      ok(start([assignment(), local("assignment-b"), direct("assignment-c")])).assignment.state,
    ).toBe("Running")
    expect(
      refused(start([assignment(), local("assignment-b"), local("assignment-c")])),
    ).toMatchObject({ _tag: "OverBudget" })
    // With only direct work Running, a dispatch always fits, however busy the machine.
    expect(
      ok(start([assignment(), direct("assignment-b")], { cores: 1, loadAverage: 9 })).assignment
        .state,
    ).toBe("Running")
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
