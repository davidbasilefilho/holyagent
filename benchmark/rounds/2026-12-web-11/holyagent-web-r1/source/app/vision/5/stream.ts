import { DAY_END, DAY_START } from "../../tide/model"

// The course of the stream. It winds down the panel in soft curves: across is a share of the panel's
// width, in percent, and down is the minute of the day, so a pebble always lies on the water.

const MIDDLE = 36
const SWAY = 7
const BEND = 210

/** Half the width of the water, in percent of the panel. */
export const HALF = 15

/** The middle of the water at a minute of the day. */
export const across = (minute: number) =>
  Number((MIDDLE + SWAY * Math.sin(((minute - DAY_START) / BEND) * Math.PI)).toFixed(3))

const SAMPLE = 10

/** A line that follows the stream, a fixed way off its middle. */
const course = (from: number, to: number, away: number) => {
  const points: Array<string> = []
  for (let minute = from; minute < to; minute += SAMPLE)
    points.push(`${(across(minute) + away).toFixed(2)},${(minute - DAY_START).toFixed(2)}`)
  points.push(`${(across(to) + away).toFixed(2)},${(to - DAY_START).toFixed(2)}`)
  return points
}

export const line = (from: number, to: number, away: number) =>
  `M${course(from, to, away).join(" L")}`

/** The water itself: down one bank and back up the other. */
export const WATER = `M${course(DAY_START, DAY_END, -HALF).join(" L")} L${course(
  DAY_START,
  DAY_END,
  HALF,
)
  .toReversed()
  .join(" L")} Z`

/** Where a pebble rests in the jar, and how large it is there. */
export interface Rest {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly tilt: number
}

const JAR = { left: 26, right: 194, floor: 268 } as const

/** The places of `count` pebbles in the jar, filled from the floor up. */
export const pile = (count: number): ReadonlyArray<Rest> => {
  const row = count <= 4 ? 2 : count <= 9 ? 3 : 4
  const room = (JAR.right - JAR.left) / row
  const width = room - 4
  const height = Math.min(52, width * 0.74)
  return Array.from({ length: count }, (_, index) => {
    const level = Math.floor(index / row)
    const lean = level % 2 === 0 ? -3 : 3
    return {
      x: Number((JAR.left + (index % row) * room + room / 2 + lean).toFixed(2)),
      y: Number((JAR.floor - height / 2 - level * (height - 3) - (index % 2) * 3).toFixed(2)),
      width: Number(width.toFixed(2)),
      height: Number(height.toFixed(2)),
      tilt: ((index * 47) % 22) - 11,
    }
  })
}
