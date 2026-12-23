import { DAY_END, DAY_START } from "../../lib/tide"

/**
 * The geometry of the ring. The eighteen waking hours take 19 degrees each, clockwise from the top;
 * the 18 degrees left over are the night, a gap between midnight and six.
 */
const PER_HOUR = 19
const GAP = 18

export const RADIUS = 236
export const BAND = 46

/** The angle of a time on an unturned ring, in degrees clockwise from the top. */
export const angleOf = (minutes: number) => ((minutes - DAY_START) / 60) * PER_HOUR + GAP / 2

export const minutesAt = (degrees: number) => {
  const turned = ((degrees % 360) + 360) % 360
  const minutes = ((turned - GAP / 2) / PER_HOUR) * 60 + DAY_START
  return Math.min(DAY_END, Math.max(DAY_START, minutes))
}

const round = (value: number) => Math.round(value * 1000) / 1000

export const polar = (radius: number, degrees: number) => {
  const radians = (degrees * Math.PI) / 180
  return { x: round(radius * Math.sin(radians)), y: round(-radius * Math.cos(radians)) }
}

/** An arc along the ring, from one angle clockwise to another. */
export const arc = (radius: number, from: number, to: number) => {
  const a = polar(radius, from)
  const b = polar(radius, to)
  return `M${a.x} ${a.y}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x} ${b.y}`
}

/** The arc of a task, a hair short at both ends so neighbours stay apart. */
export const taskArc = (start: number, minutes: number, radius = RADIUS) =>
  arc(radius, angleOf(start) + 0.35, angleOf(start + minutes) - 0.35)

/** The turn nearest to `from` that brings `minutes` to the top. */
export const turnFor = (minutes: number, from: number) => {
  const away = -angleOf(minutes) - from
  return from + away - Math.round(away / 360) * 360
}
