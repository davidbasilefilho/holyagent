import type { Assignment } from "./assignment.ts"
import { OverBudget } from "./errors.ts"
import type { Project } from "./project.ts"
import { isWriter } from "./route.ts"

/** What the machine offers at the moment of a dispatch. Read at use time and never stored. */
export interface MachineReading {
  /** Logical cores. */
  readonly cores: number
  /** Memory available to new work, in bytes. */
  readonly freeMemoryBytes: number
  /** The one-minute load average; 0 where the system has none (Windows). */
  readonly loadAverage: number
  /** Heavy checks currently running under the lease. */
  readonly heavyChecks: number
}

/** The resource that sets the budget. */
export type BudgetLimit = "cores" | "memory" | "load" | "pinned"

/** How many writers may run at once on this machine, and what limits it. */
export interface WriterBudget {
  readonly writers: number
  readonly limit: BudgetLimit
  readonly reading: MachineReading
}

const GIB = 1024 ** 3

/** Memory one writer needs for its tools, test runs and checkout. */
const WRITER_MEMORY_BYTES = 1.5 * GIB

/** Memory one heavy check (a full suite or a build) needs. */
const HEAVY_MEMORY_BYTES = 2 * GIB

/**
 * The number of writers the machine can carry at once, at least 1 so work always progresses. Half
 * the cores not held by heavy checks, so each writer's own targeted checks have a core and the
 * editor and git have room; free memory at 1.5 GiB a writer; and the cores the one-minute load
 * average leaves idle, which also counts what other programs use.
 */
export const writerBudget = (reading: MachineReading): WriterBudget => {
  const cores = Math.max(1, Math.floor(reading.cores))
  const limits: ReadonlyArray<readonly [BudgetLimit, number]> = [
    ["cores", Math.floor(Math.max(1, cores - reading.heavyChecks) / 2)],
    ["memory", Math.floor(reading.freeMemoryBytes / WRITER_MEMORY_BYTES)],
    ["load", Math.floor(cores - reading.loadAverage)],
  ]
  const [limit, writers] = limits.reduce((least, next) => (next[1] < least[1] ? next : least))
  return { writers: Math.max(1, writers), limit, reading }
}

/**
 * How many heavy checks may hold the lease at once: a quarter of the cores, and as many as free
 * memory carries at 2 GiB each, at least 1. A 4-core machine runs one at a time.
 */
export const heavySlots = (reading: MachineReading): number =>
  Math.max(
    1,
    Math.min(
      Math.floor(reading.cores / 4),
      Math.floor(reading.freeMemoryBytes / HEAVY_MEMORY_BYTES),
    ),
  )

/** The name of the environment variable that pins the writer budget. */
export const BUDGET_VARIABLE = "HOLYAGENT_WRITER_BUDGET"

/**
 * The budget a caller fixed with {@link BUDGET_VARIABLE}, or undefined when the value is not a
 * whole number of at least 1 (a typo then falls back to the derived budget instead of stopping
 * work). It exists for tests that dispatch several writers and for an operator who knows better; it
 * is read from the environment of the process and stored nowhere.
 */
export const pinnedBudget = (value: string | undefined): WriterBudget | undefined => {
  const writers = value === undefined || !/^\d+$/.test(value.trim()) ? 0 : Number(value)
  return writers < 1
    ? undefined
    : {
        writers,
        limit: "pinned",
        reading: { cores: 0, freeMemoryBytes: 0, loadAverage: 0, heavyChecks: 0 },
      }
}

const describe = (budget: WriterBudget): string =>
  budget.limit === "pinned" ? `set by ${BUDGET_VARIABLE}` : describeReading(budget.reading)

const describeReading = ({
  cores,
  freeMemoryBytes,
  loadAverage,
  heavyChecks,
}: MachineReading): string =>
  `${cores} cores, ${(freeMemoryBytes / GIB).toFixed(1)} GiB free memory, load ${loadAverage.toFixed(1)}, ${heavyChecks} heavy ${heavyChecks === 1 ? "check" : "checks"} running`

const WAIT_FOR: Readonly<Record<BudgetLimit, (budget: WriterBudget) => string>> = {
  pinned: () => "a Running writer to close",
  cores: ({ reading }) =>
    reading.heavyChecks > 0
      ? "a heavy check to finish or a Running writer to close"
      : "a Running writer to close",
  memory: () => "memory to free up or a Running writer to close",
  load: ({ reading }) =>
    `the load average to fall below ${Math.max(1, reading.cores - 1)} or a Running writer to close`,
}

/**
 * Whether dispatching a writer would exceed the machine's budget, or undefined when it fits. Only
 * writers count, and only those with a recorded work tree, which are the ones this machine's clone
 * dispatched: another machine's Running writers load that machine. With no writer Running a
 * dispatch always fits, so a busy machine slows the work and never stops it.
 */
export const budgetBlock = (
  project: Project,
  assignment: Assignment,
  budget: WriterBudget,
): OverBudget | undefined => {
  if (!isWriter(assignment.roleTask)) return undefined
  const running = project.assignments.filter(
    (row) =>
      row.state === "Running" && isWriter(row.roleTask) && row.specialist?.workTree !== undefined,
  ).length
  if (running === 0 || running < budget.writers) return undefined
  return new OverBudget({
    id: assignment.id,
    running,
    writers: budget.writers,
    limit: budget.limit,
    detail: describe(budget),
    waitFor: WAIT_FOR[budget.limit](budget),
  })
}
