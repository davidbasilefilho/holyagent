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
  /**
   * The cores the machine kept busy during a short sample taken with this reading, whatever ran
   * (other work trees, builds, other programs). Absent where the system gives no CPU times; the
   * budget then falls back to the load average.
   */
  readonly busyCores?: number
  /**
   * When the reading was taken, in epoch milliseconds. The age of a Running writer counts from it,
   * so that a writer that has only just started is not taken for an idle one; without it no writer
   * counts as just started.
   */
  readonly takenAt?: number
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

/** Memory one heavy check (a full suite or a build) needs, where what it used before is not known. */
export const HEAVY_MEMORY_BYTES = 2 * GIB

/** The most memory kept from the heavy checks on a large machine. */
const KEPT_FROM_HEAVY_BYTES = 8 * GIB

/**
 * The memory all heavy checks of a machine may use together, of its `total`: half of it, and all
 * but 8 GiB of a large one. The rest stays with the programs in use, whatever the checks do.
 */
export const heavyMemory = (total: number): number =>
  Math.floor(total - Math.min(total / 2, KEPT_FROM_HEAVY_BYTES))

/**
 * The most writers a measured reading allows per core. A writer spends most of its time waiting on
 * the model, so the cores in use, not the number of writers, show the load; this cap only keeps a
 * large fan-out from exhausting the machine's processes and memory bandwidth.
 */
export const WRITERS_PER_CORE = 2

/** The idle cores a writer needs to start: its checkout, git and its own targeted checks. */
export const WRITER_CORES = 1

/**
 * How long a writer counts as just started: its checks and tools have not reached full use yet, so
 * the sample of the machine does not show what it is about to ask for.
 */
export const RAMP_MS = 60_000

/** The cores held back for each writer that has just started, until its load shows in the sample. */
export const RAMP_CORES = 0.5

/**
 * The number of writers the machine can carry at once, at least 1 so work always progresses.
 *
 * With a measured reading (`busyCores`), the writers are capped by {@link WRITERS_PER_CORE} per
 * core (writers mostly wait on the model, so an idle 4-core machine takes 8) and by free memory at
 * 1.5 GiB each; the cores in use are judged by {@link budgetBlock} against the writers actually
 * Running, so a light task is not refused on a machine that is mostly idle and a loaded machine
 * still refuses.
 *
 * Without one (the system gave no CPU times), the older rule applies: the least of half the cores
 * not held by heavy checks, so each writer's own targeted checks have a core and the editor and git
 * have room; free memory at 1.5 GiB a writer; and the cores the one-minute load average leaves
 * idle, which also counts what other programs use.
 */
export const writerBudget = (reading: MachineReading): WriterBudget => {
  const cores = Math.max(1, Math.floor(reading.cores))
  const memory = Math.floor(reading.freeMemoryBytes / WRITER_MEMORY_BYTES)
  const limits: ReadonlyArray<readonly [BudgetLimit, number]> =
    reading.busyCores === undefined
      ? [
          ["cores", Math.floor(Math.max(1, cores - reading.heavyChecks) / 2)],
          ["memory", memory],
          ["load", Math.floor(cores - reading.loadAverage)],
        ]
      : [
          ["cores", cores * WRITERS_PER_CORE],
          ["memory", memory],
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

const describe = (budget: WriterBudget, ramping = 0): string =>
  budget.limit === "pinned"
    ? `set by ${BUDGET_VARIABLE}`
    : budget.limit === "cores" && budget.reading.busyCores !== undefined
      ? `at most ${WRITERS_PER_CORE} writers per core; ${describeReading(budget.reading, ramping)}`
      : describeReading(budget.reading, ramping)

const describeReading = (
  { cores, freeMemoryBytes, loadAverage, heavyChecks, busyCores }: MachineReading,
  ramping: number,
): string =>
  [
    `${cores} cores`,
    `${(freeMemoryBytes / GIB).toFixed(1)} GiB free memory`,
    `load ${loadAverage.toFixed(1)}`,
    ...(busyCores === undefined ? [] : [`${busyCores.toFixed(1)} cores busy`]),
    ...(ramping === 0
      ? []
      : [
          `${ramping} ${ramping === 1 ? "writer" : "writers"} started in the last minute holding ${(ramping * RAMP_CORES).toFixed(1)} cores`,
        ]),
    `${heavyChecks} heavy ${heavyChecks === 1 ? "check" : "checks"} running`,
  ].join(", ")

const WAIT_FOR: Readonly<Record<BudgetLimit, (budget: WriterBudget) => string>> = {
  pinned: () => "a Running writer to close",
  cores: ({ reading }) =>
    reading.heavyChecks > 0
      ? "a heavy check to finish or a Running writer to close"
      : "a Running writer to close",
  memory: () => "memory to free up or a Running writer to close",
  load: ({ reading }) =>
    reading.busyCores === undefined
      ? `the load average to fall below ${Math.max(1, reading.cores - 1)} or a Running writer to close`
      : "a core to free up or a Running writer to close",
}

/** Whether a Running writer started within {@link RAMP_MS} of the reading. */
const justStarted = (row: Assignment, takenAt: number | undefined): boolean =>
  takenAt !== undefined && takenAt - Date.parse(row.specialist?.startedAt ?? "") < RAMP_MS

/**
 * Whether dispatching a writer would exceed the machine's budget, or undefined when it fits. Only
 * writers count, and only those with a recorded work tree, which are the ones this machine's clone
 * dispatched: another machine's Running writers load that machine. Work the root does itself
 * (direct work) does not count as a writer: whatever it asks of the machine shows in the reading.
 * With no writer Running a dispatch always fits, so a busy machine slows the work and never stops
 * it.
 *
 * With a measured reading a writer also needs {@link WRITER_CORES} idle cores, after holding back
 * {@link RAMP_CORES} for each Running writer that started within {@link RAMP_MS} of the reading,
 * since the sample has not yet seen what those will use. That is how a light task starts on a
 * machine that is mostly idle, and a third writer waits while two are at work.
 */
export const budgetBlock = (
  project: Project,
  assignment: Assignment,
  budget: WriterBudget,
): OverBudget | undefined => {
  if (!isWriter(assignment.roleTask)) return undefined
  const writers = project.assignments.filter(
    (row) =>
      row.state === "Running" &&
      isWriter(row.roleTask) &&
      row.specialist?.workTree !== undefined &&
      row.specialist.direct !== true,
  )
  const running = writers.length
  if (running === 0) return undefined
  if (running >= budget.writers)
    return new OverBudget({
      id: assignment.id,
      running,
      writers: budget.writers,
      limit: budget.limit,
      detail: describe(budget),
      waitFor: WAIT_FOR[budget.limit](budget),
    })
  const { reading } = budget
  if (budget.limit === "pinned" || reading.busyCores === undefined) return undefined
  const ramping = writers.filter((row) => justStarted(row, reading.takenAt)).length
  if (reading.cores - reading.busyCores - ramping * RAMP_CORES >= WRITER_CORES) return undefined
  return new OverBudget({
    id: assignment.id,
    running,
    writers: running,
    limit: "load",
    detail: describe(budget, ramping),
    waitFor: WAIT_FOR.load(budget),
  })
}
