import type { Task } from "../../_tide/data"
import { DAY_LENGTH, DAY_START } from "../../_tide/time"

/** The stream's height for each minute of the day, in pixels. */
export const PER_MINUTE = 1.4

export const STREAM_HEIGHT = DAY_LENGTH * PER_MINUTE

/** How far the stream bends to the side at a minute, from -1 to 1. */
export const bendAt = (minute: number) =>
  Math.sin(((minute - DAY_START) / DAY_LENGTH) * Math.PI * 2 * 3.5 + 0.6)

/** The drawing's own units: half its width, how far a bend reaches and how wide the water is. */
export const STREAM = { half: 130, bend: 46, water: 112 }

/** The line down the middle of the stream. */
export const COURSE = Array.from({ length: DAY_LENGTH / 15 + 3 }, (_, index) => {
  const minute = DAY_START + (index - 1) * 15
  const x = (bendAt(minute) * STREAM.bend).toFixed(1)
  const y = ((minute - DAY_START) * PER_MINUTE).toFixed(1)
  return `${index === 0 ? "M" : "L"}${x} ${y}`
}).join("")

/** How wide a pebble is: its area grows with the length of its task. */
export const sizeOf = (minutes: number) => Math.round(18 + 6.6 * Math.sqrt(minutes))

const OUTLINES = [
  "58% 42% 52% 48% / 54% 50% 50% 46%",
  "46% 54% 44% 56% / 50% 58% 42% 50%",
  "52% 48% 60% 40% / 46% 52% 48% 54%",
  "42% 58% 50% 50% / 56% 46% 54% 44%",
]

/** A pebble's own outline, the same wherever it lies. */
export const outlineOf = (id: string) =>
  OUTLINES[
    Array.from(id).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % OUTLINES.length
  ] ?? "50%"

export type Side = "left" | "right"

const other = (side: Side): Side => (side === "left" ? "right" : "left")

/** The bank with more room at a minute: the inside of the bend. */
const roomy = (minute: number): Side => (bendAt(minute) > 0 ? "left" : "right")

const CARD = 60

/** The bank each task's card stands on, so that close neighbours do not cover one another. */
export const sidesOf = (tasks: ReadonlyArray<Task & { readonly start: number }>) => {
  const last: Record<Side, number> = { left: -CARD, right: -CARD }
  return tasks.map((task) => {
    const middle = task.start + task.minutes / 2
    const y = (middle - DAY_START) * PER_MINUTE
    const wanted = roomy(middle)
    const side = y - last[wanted] < CARD && y - last[other(wanted)] >= CARD ? other(wanted) : wanted
    last[side] = y
    return { task, middle, side }
  })
}

/** The bank an hour is marked on: across from a card that is near, else the narrow one. */
export const hourSide = (
  minute: number,
  cards: ReadonlyArray<{ readonly middle: number; readonly side: Side }>,
) => {
  const near = cards.find((card) => Math.abs(card.middle - minute) * PER_MINUTE < CARD - 18)
  return near === undefined ? other(roomy(minute)) : other(near.side)
}

/** The jar's inside, in the units of its drawing. */
export const JAR = { left: 24, right: 196, floor: 236, brim: 62 }

/** The pebbles a task fills the jar with, each a few minutes of focus, piled from the floor up. */
export const pileOf = (minutes: number) => {
  const unit = minutes <= 90 ? 5 : minutes <= 180 ? 10 : 15
  const count = Math.max(1, Math.round(minutes / unit))
  const across = count <= 6 ? 3 : count <= 12 ? 4 : 5
  const width = (JAR.right - JAR.left) / across
  const height = width * 0.74
  const pebbles: Array<{ x: number; y: number; turn: number }> = []
  for (let row = 0; pebbles.length < count; row += 1) {
    const here = Math.min(row % 2 === 0 ? across : across - 1, count - pebbles.length)
    const full = row % 2 === 0 ? across : across - 1
    for (let index = 0; index < here; index += 1)
      pebbles.push({
        x: (JAR.left + JAR.right) / 2 + (index - (full - 1) / 2) * width,
        y: JAR.floor - 3 - height * (row * 0.9 + 0.5),
        turn: ((pebbles.length * 47) % 24) - 12,
      })
  }
  return { unit, width: width - 4, height: height - 3, pebbles }
}
