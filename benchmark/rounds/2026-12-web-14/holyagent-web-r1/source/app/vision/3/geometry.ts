import { DAY_END, DAY_START, dayShare } from "../../tide/model"

/** The drawing is a square of this size, with the clock's centre in its middle. */
export const SIZE = 680
export const CENTRE = SIZE / 2
/** The ring's middle line and width, and the thin track of focused time inside it. */
export const RING = 266
export const RING_WIDTH = 56
export const TRACK = 226
export const LABELS = 318

/** The waking hours take this many degrees; the rest of the circle is the night. */
const DAY_DEGREES = 342
export const NIGHT_DEGREES = 360 - DAY_DEGREES

/** The angle of a time, clockwise from the start of the night's middle. */
export const angleOf = (minutes: number) => NIGHT_DEGREES / 2 + dayShare(minutes) * DAY_DEGREES

const point = (radius: number, angle: number) => {
  const turn = ((angle - 90) * Math.PI) / 180
  return `${(radius * Math.cos(turn)).toFixed(2)} ${(radius * Math.sin(turn)).toFixed(2)}`
}

/** An arc around the centre between two angles, clockwise. */
export const arc = (radius: number, from: number, to: number) =>
  `M${point(radius, from)} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(radius, to)}`

/** The arc of a stretch of the day, a hair short so that neighbours stay apart. */
export const dayArc = (radius: number, start: number, end: number, gap = 0.35) =>
  arc(radius, angleOf(start) + gap, Math.max(angleOf(start) + gap + 0.05, angleOf(end) - gap))

/** The time under a point given from the centre, on a ring turned by `turn` degrees, or null. */
export const timeAt = (x: number, y: number, turn: number) => {
  const angle = ((((Math.atan2(y, x) * 180) / Math.PI + 90 - turn) % 360) + 360) % 360
  const time = DAY_START + ((angle - NIGHT_DEGREES / 2) / DAY_DEGREES) * (DAY_END - DAY_START)
  return time < DAY_START || time > DAY_END ? null : time
}

/** The way from one angle to another that turns the ring the least. */
export const shortestTurn = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180
