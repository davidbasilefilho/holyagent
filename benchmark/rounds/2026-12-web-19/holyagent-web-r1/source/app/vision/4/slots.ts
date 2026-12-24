import { DAY_START, STEP } from "../../tide/model"

/** How many quarter-hour slots a length of time takes. */
export const slotsIn = (minutes: number) => Math.round(minutes / STEP)

/** A stretch of a run of slots inside one row of the card. */
export interface Stretch {
  readonly row: number
  readonly column: number
  readonly slots: number
}

/** Splits a run of slots into the rows of the card, one row for each hour. */
export const stretches = (start: number, minutes: number): ReadonlyArray<Stretch> => {
  const list: Array<Stretch> = []
  let slot = slotsIn(start - DAY_START)
  let rest = slotsIn(minutes)
  while (rest > 0) {
    const column = slot % 4
    const slots = Math.min(4 - column, rest)
    list.push({ row: Math.floor(slot / 4), column, slots })
    slot += slots
    rest -= slots
  }
  return list
}

/** The stretch with the most room for a title, the first of them when several are as long. */
export const longest = (list: ReadonlyArray<Stretch>) =>
  list.reduce((best, stretch) => (stretch.slots > best.slots ? stretch : best))
