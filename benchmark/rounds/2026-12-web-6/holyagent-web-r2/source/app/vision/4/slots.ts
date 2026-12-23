import { DAY_END, DAY_START, STEP } from "../../tide/data"

/** The card has a row for each hour and a column for each quarter of it. */
export const ROWS = (DAY_END - DAY_START) / 60
export const COLUMNS = 60 / STEP

/** The part of a task that lies in one hour: a run of slots along a row of the card. */
export interface Run {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** How many of the task's slots come before this run. */
  readonly before: number
}

/** Cuts a stretch of the day into runs, one for each hour it touches. */
export const runsOf = (start: number, duration: number) => {
  const first = (start - DAY_START) / STEP
  const count = duration / STEP
  const runs: Array<Run> = []
  for (let slot = 0; slot < count;) {
    const cell = first + slot
    const column = cell % COLUMNS
    const slots = Math.min(COLUMNS - column, count - slot)
    runs.push({ row: Math.floor(cell / COLUMNS), column, slots, before: slot })
    slot += slots
  }
  return runs
}

/** The run with the most room for the task's name: the longest, and the first of those. */
export const widest = (runs: ReadonlyArray<Run>) =>
  runs.reduce((best, run) => (run.slots > best.slots ? run : best))

/** A length as "1:15", hours and minutes. */
export const hoursMinutes = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(Math.floor(minutes % 60)).padStart(2, "0")}`
