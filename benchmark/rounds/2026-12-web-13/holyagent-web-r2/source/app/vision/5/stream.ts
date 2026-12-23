import { DAY_END, DAY_START, STEP } from "../../tide/data"

// The course of the stream: how it winds, and on which side of it a pebble comes to rest.

/** Pixels the stream flows down in an hour. */
export const HOUR = 100

/** Half the width of the stream, in percent of its panel. */
const HALF_WIDTH = 17
const SWING = 8
/** How far a pebble lies from the middle of the stream, in percent. */
const REST = 8

export const LENGTH = ((DAY_END - DAY_START) / 60) * HOUR

export const depth = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

const round = (value: number) => Math.round(value * 100) / 100
const bend = (minutes: number) => Math.sin(((minutes - DAY_START) / 360) * 2 * Math.PI)

/** The middle of the stream at a time of day, in percent from the left. */
const middle = (minutes: number) => round(50 + SWING * bend(minutes))

export const banks = (minutes: number) => ({
  left: round(middle(minutes) - HALF_WIDTH),
  right: round(middle(minutes) + HALF_WIDTH),
})

/** The water between the banks, drawn in a box 100 wide and {@link LENGTH} high. */
export const water = () => {
  const times = Array.from(
    { length: (DAY_END - DAY_START) / STEP + 1 },
    (_, index) => DAY_START + index * STEP,
  )
  const left = times.map((time) => `${banks(time).left} ${round(depth(time))}`)
  const right = times.map((time) => `${banks(time).right} ${round(depth(time))}`)
  return `M${left.join(" L")} L${right.toReversed().join(" L")} Z`
}

/** A line of current inside the stream, `across` percent off its middle. */
export const current = (across: number) =>
  `M${Array.from({ length: (DAY_END - DAY_START) / STEP + 1 }, (_, index) => {
    const time = DAY_START + index * STEP
    return `${round(middle(time) + across)} ${round(depth(time))}`
  }).join(" L")}`

/**
 * Where a pebble rests: on one side of the stream, with its label on the other. Short tasks
 * change sides from one quarter to the next, so neighbours never lie on each other; long ones
 * follow the bend.
 */
export const restingPlace = (start: number, minutes: number) => {
  const centre = start + minutes / 2
  const right = minutes <= 30 ? (start / STEP) % 2 === 0 : bend(centre) > 0
  return {
    x: middle(centre) + (right ? REST : -REST),
    y: depth(centre),
    label: right ? ("left" as const) : ("right" as const),
  }
}

/** The size of a pebble in pixels: longer tasks are bigger stones. */
export const stone = (minutes: number) => {
  const width = Math.round(Math.min(106, 38 + minutes * 0.42))
  return { width, height: Math.round(width * 0.8) }
}
