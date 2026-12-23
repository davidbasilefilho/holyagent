import { DAY_END, DAY_START } from "../../tide/data"

// The geometry of the ring. The waking hours take 336 degrees; the gap left is the night.

/** The drawing is a square of this many units with the centre of the ring in its middle. */
export const SIZE = 640
export const RADIUS = 246
export const WIDTH = 54

const SWEEP = 336
const LEAD = (360 - SWEEP) / 2

/** Where a minute of the day sits on the ring, in degrees clockwise from 06:00 and its lead. */
export const angleOf = (minutes: number) =>
  LEAD + ((minutes - DAY_START) / (DAY_END - DAY_START)) * SWEEP

/** The minute of the day at an angle, or null in the gap of the night. */
export const minuteAt = (angle: number) => {
  const turned = ((angle % 360) + 360) % 360
  if (turned < LEAD / 2 || turned > 360 - LEAD / 2) return null
  const minutes = DAY_START + ((turned - LEAD) / SWEEP) * (DAY_END - DAY_START)
  return Math.min(DAY_END, Math.max(DAY_START, minutes))
}

// Rounded, so the page the server wrote and the one the browser draws agree to the digit.
const round = (value: number) => Math.round(value * 100) / 100

const point = (radius: number, degrees: number) => {
  const radians = (degrees * Math.PI) / 180
  return `${round(Math.sin(radians) * radius)} ${round(-Math.cos(radians) * radius)}`
}

/** An arc around the centre, to be drawn with a stroke. */
export const arc = (radius: number, from: number, to: number) =>
  `M${point(radius, from)} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(radius, to)}`

/** The outline of a piece of the ring. */
export const piece = (inner: number, outer: number, from: number, to: number) => {
  const large = to - from > 180 ? 1 : 0
  return [
    `M${point(inner, from)}`,
    `L${point(outer, from)}`,
    `A${outer} ${outer} 0 ${large} 1 ${point(outer, to)}`,
    `L${point(inner, to)}`,
    `A${inner} ${inner} 0 ${large} 0 ${point(inner, from)}`,
    "Z",
  ].join(" ")
}

/** The turn that brings an angle to the top the short way round from the turn before. */
export const turnTo = (angle: number, before: number) => {
  const away = (((-angle - before) % 360) + 540) % 360
  return round(before + away - 180)
}
