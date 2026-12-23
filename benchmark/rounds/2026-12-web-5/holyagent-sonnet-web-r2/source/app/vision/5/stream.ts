import { DAY_LENGTH, DAY_START, HOURS } from "../../tide/data"
import type { ScheduledTask } from "../../tide/planner"

/** The course of the stream: where its middle and its banks lie at each minute of the day. */

/** Pixels of stream for one hour; the style sheet sets the same height. */
export const HOUR = 112
export const HEIGHT = (DAY_LENGTH / 60) * HOUR

const SWING = 13
const HALF = 17
const BEND = 5.4 * HOUR

const round = (value: number) => Math.round(value * 100) / 100

export const yAt = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

/** The middle of the water at a minute, in percent of the width. */
export const middleAt = (minutes: number) =>
  round(50 + SWING * Math.sin((yAt(minutes) / BEND) * 2 * Math.PI))

const STEP = 5
const COURSE = Array.from({ length: DAY_LENGTH / STEP + 1 }, (_, index) => {
  const minutes = DAY_START + index * STEP
  return { x: middleAt(minutes), y: round(yAt(minutes)) }
})

const line = (offset: number) => COURSE.map(({ x, y }) => `${round(x + offset)} ${y}`)

/** The water as a closed shape, `spread` percent wider on each side than the stream itself. */
export const waterShape = (spread: number) =>
  `M${line(-HALF - spread).join("L")}L${line(HALF + spread)
    .toReversed()
    .join("L")}Z`

/** A line of current that follows the bends. */
export const currentLine = (offset: number) => `M${line(offset).join("L")}`

/** How wide a pebble is for its length in minutes. */
export const widthOf = (duration: number) => Math.min(150, Math.round(28 + duration * 1.25))

export type Side = "left" | "right"

/** The bank with more room beside a pebble, where its card goes. */
export const cardSide = (task: { readonly start: number; readonly duration: number }): Side =>
  middleAt(task.start + task.duration / 2) <= 50 ? "right" : "left"

/** The bank a mark goes on: the narrow one, or the other when a card lies there. */
export const markSide = (minutes: number, agenda: ReadonlyArray<ScheduledTask>): Side => {
  const narrow: Side = middleAt(minutes) <= 50 ? "left" : "right"
  const taken = agenda.some(
    (task) =>
      cardSide(task) === narrow &&
      minutes > task.start - 8 &&
      minutes < task.start + task.duration + 8,
  )
  return taken ? (narrow === "left" ? "right" : "left") : narrow
}

/** How far a bank is from the edge of the panel on its own side, in percent. */
export const bankAt = (minutes: number, side: Side) =>
  round(side === "left" ? 100 - (middleAt(minutes) - HALF) : middleAt(minutes) + HALF)

export const MARKS = HOURS.slice(1)
