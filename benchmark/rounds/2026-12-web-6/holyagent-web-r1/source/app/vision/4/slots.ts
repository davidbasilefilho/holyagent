/** The card as a matrix: each hour is a row, each quarter of it a column. */
import { DAY_START, QUARTER } from "@/lib/tide/plan"

export const ROWS = 18
export const COLUMNS = 4

export interface Segment {
  readonly row: number
  /** The first column, and how many columns the segment covers. */
  readonly column: number
  readonly cells: number
  /** How many slots of the run come before this segment. */
  readonly before: number
}

/** Splits a run of slots at the end of each row. */
export const segments = (start: number, duration: number): ReadonlyArray<Segment> => {
  const parts: Array<Segment> = []
  const first = (start - DAY_START) / QUARTER
  const count = duration / QUARTER
  let before = 0
  while (before < count) {
    const slot = first + before
    const column = slot % COLUMNS
    const cells = Math.min(COLUMNS - column, count - before)
    parts.push({ row: Math.floor(slot / COLUMNS), column, cells, before })
    before += cells
  }
  return parts
}

interface Run {
  readonly slots: number
  /** Minutes focused. */
  readonly focused: number
  readonly done: boolean
}

/** How many slots of a run are punched: one for each quarter focused, and all once it is done. */
export const punched = ({ slots, focused, done }: Run) =>
  done ? slots : Math.min(slots, Math.floor(focused / QUARTER))
