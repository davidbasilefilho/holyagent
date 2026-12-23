import { DAY_END, DAY_START } from "../../tide/data"

/** The ring's geometry, in the units of a 600 by 600 drawing. Angles are degrees from the top. */
export const SIZE = 600
export const CENTER = SIZE / 2
export const RADIUS = 236
export const BAND = 48

/** The waking hours take all of the circle but a gap at the bottom, which is the night. */
const HALF = 168
const DEGREES = (HALF * 2) / (DAY_END - DAY_START)

export const angleOf = (minute: number) => -HALF + (minute - DAY_START) * DEGREES

export const minuteOf = (angle: number) => {
  const turned = ((((angle + 180) % 360) + 360) % 360) - 180
  return DAY_START + (Math.min(HALF, Math.max(-HALF, turned)) + HALF) / DEGREES
}

const point = (angle: number, radius: number) => {
  const radians = (angle * Math.PI) / 180
  const x = CENTER + Math.sin(radians) * radius
  const y = CENTER - Math.cos(radians) * radius
  return `${x.toFixed(2)} ${y.toFixed(2)}`
}

/** An arc between two minutes of the day, trimmed so neighbours do not touch. */
export const arc = (start: number, end: number, radius = RADIUS, trim = 0) => {
  const from = angleOf(start) + trim
  const to = Math.max(from + 0.05, angleOf(end) - trim)
  const large = to - from > 180 ? 1 : 0
  return `M${point(from, radius)}A${radius} ${radius} 0 ${large} 1 ${point(to, radius)}`
}

/** The turn closest to `current` that brings a minute of the day to the top. */
export const turnTo = (current: number, minute: number) => {
  const wanted = -angleOf(minute)
  return current + ((((wanted - current + 180) % 360) + 360) % 360) - 180
}
