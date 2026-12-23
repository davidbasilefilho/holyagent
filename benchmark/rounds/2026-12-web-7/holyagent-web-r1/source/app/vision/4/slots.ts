import { DAY_END, DAY_START, STEP } from "../../tide/data"

/** The card's arithmetic: every hour is a row of four slots. */

export const ROWS = (DAY_END - DAY_START) / 60
export const COLUMNS = 60 / STEP

export const slotCount = (minutes: number) => Math.round(minutes / STEP)

/** A run of slots within one row of the card. */
export interface Run {
  readonly row: number
  readonly column: number
  readonly length: number
  /** How many of the task's slots come before this run. */
  readonly before: number
}

/** Cuts a stretch of the day into the runs it takes, row by row. */
export const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  const first = slotCount(start - DAY_START)
  const end = first + slotCount(minutes)
  for (let slot = first; slot < end;) {
    const column = slot % COLUMNS
    const length = Math.min(COLUMNS - column, end - slot)
    runs.push({ row: Math.floor(slot / COLUMNS), column, length, before: slot - first })
    slot += length
  }
  return runs
}

/** The place of a run on the card's grid, whose first column holds the hours. */
export const placeOf = ({ row, column, length }: Run) => ({
  gridRow: row + 2,
  gridColumn: `${column + 2} / span ${length}`,
})
