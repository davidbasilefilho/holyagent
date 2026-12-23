import { DAY_END, DAY_START } from "../../tide/data"

// The geometry of the clock face. The ring holds 06:00 to 24:00 clockwise and leaves a small gap
// for the night. Angles are degrees clockwise from the top; lengths are units of the drawing.

export const HALF = 210
export const INNER = 140
export const OUTER = 176

const SPAN = 342
const GAP = (360 - SPAN) / 2

const mod = (value: number, by: number) => ((value % by) + by) % by

export const angleOf = (minute: number) =>
  GAP + ((minute - DAY_START) / (DAY_END - DAY_START)) * SPAN

/** The minute at an angle of the face, or null in the gap of the night. */
export const minuteOf = (angle: number) => {
  const along = mod(angle, 360) - GAP
  return along < 0 || along > SPAN ? null : DAY_START + (along / SPAN) * (DAY_END - DAY_START)
}

const round = (value: number) => Math.round(value * 1000) / 1000

export const point = (radius: number, angle: number) => {
  const radians = ((angle - 90) * Math.PI) / 180
  return [round(radius * Math.cos(radians)), round(radius * Math.sin(radians))] as const
}

export const arc = (radius: number, from: number, to: number) => {
  const [x0, y0] = point(radius, from)
  const [x1, y1] = point(radius, to)
  return `M${x0} ${y0}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`
}

/** A piece of the ring, drawn a little small so a round-joined stroke of 6 fills it out again. */
export const sector = (from: number, to: number, inner = INNER, outer = OUTER) => {
  const trim = (3.6 / ((inner + outer) / 2)) * (180 / Math.PI)
  const a = from + trim
  const b = Math.max(a + 0.05, to - trim)
  const large = b - a > 180 ? 1 : 0
  const [x0, y0] = point(outer - 3, a)
  const [x1, y1] = point(outer - 3, b)
  const [x2, y2] = point(inner + 3, b)
  const [x3, y3] = point(inner + 3, a)
  return `M${x0} ${y0}A${outer - 3} ${outer - 3} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${inner + 3} ${inner + 3} 0 ${large} 0 ${x3} ${y3}Z`
}

/** The turn nearest to `from` that shows the same angle as `to`: the ring never takes the long way. */
export const nearest = (from: number, to: number) => from + mod(to - from + 180, 360) - 180
