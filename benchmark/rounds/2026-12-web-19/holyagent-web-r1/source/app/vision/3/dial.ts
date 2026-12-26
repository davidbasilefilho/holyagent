import { DAY_END, DAY_START } from "../../tide/model"

// The geometry of the ring, in a square of 1000 units. The waking hours take 345 degrees, and the
// rest is the gap in which the night lies.

const MIDDLE = 500
export const RADIUS = 396
const SPAN = 345
const GAP = 360 - SPAN

const PER_MINUTE = SPAN / (DAY_END - DAY_START)

/** The angle of a time on the ring before it turns, in degrees clockwise from the top. */
export const angleOf = (minute: number) => (minute - DAY_START) * PER_MINUTE

/** The angle in the middle of the gap. */
export const NIGHT = SPAN + GAP / 2

/** The time at an angle, which may lie a little before or after the day when it is in the gap. */
export const minuteAt = (angle: number) => {
  const turned = ((angle % 360) + 360) % 360
  return DAY_START + (turned > NIGHT ? turned - 360 : turned) / PER_MINUTE
}

/** A point of the dial. */
export const pointAt = (angle: number, radius: number) => {
  const turn = ((angle - 90) * Math.PI) / 180
  const round = (value: number) => Math.round(value * 100) / 100
  return {
    x: round(MIDDLE + Math.cos(turn) * radius),
    y: round(MIDDLE + Math.sin(turn) * radius),
  }
}

/** The path of an arc between two angles. */
export const arc = (from: number, to: number, radius = RADIUS) => {
  const start = pointAt(from, radius)
  const end = pointAt(Math.max(to, from + 0.01), radius)
  return `M${start.x} ${start.y}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${end.x} ${end.y}`
}
