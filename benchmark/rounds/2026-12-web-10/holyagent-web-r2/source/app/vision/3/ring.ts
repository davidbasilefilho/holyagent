import { DAY_END, DAY_START } from "../../../lib/tide/data"

/** The ring's drawing space: a square of this size, with the ring in its middle. */
export const SIZE = 640
export const CENTRE = SIZE / 2
export const RADIUS = 244
export const BAND = 50

/** The waking hours fill the ring but for a small gap, where the night is. */
const SWEEP = 342
const FROM = (360 - SWEEP) / 2
const SPAN = DAY_END - DAY_START

/** The angle of a minute of the day, in degrees clockwise from the top. */
export const angleOf = (minute: number) => FROM + ((minute - DAY_START) / SPAN) * SWEEP

/** The minute of the day at an angle: the inverse of {@link angleOf}. */
export const minuteAt = (angle: number) => {
  const turned = ((angle % 360) + 360) % 360
  return DAY_START + ((turned - FROM) / SWEEP) * SPAN
}

const round = (value: number) => Math.round(value * 100) / 100

export const pointAt = (angle: number, radius: number) => {
  const radians = ((angle - 90) * Math.PI) / 180
  return {
    x: round(CENTRE + radius * Math.cos(radians)),
    y: round(CENTRE + radius * Math.sin(radians)),
  }
}

/** An arc along the ring between two minutes, a hair short of each end so neighbours stay apart. */
export const arcPath = (start: number, end: number, radius = RADIUS, gap = 0.5) => {
  const from = angleOf(start) + gap
  const to = angleOf(end) - gap
  const a = pointAt(from, radius)
  const b = pointAt(to, radius)
  return `M${a.x} ${a.y}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x} ${b.y}`
}

/** The turn nearest to `current` that brings `angle` to the top. */
export const turnTo = (current: number, angle: number) => {
  const away = (((-angle - current) % 360) + 540) % 360
  return current + away - 180
}
