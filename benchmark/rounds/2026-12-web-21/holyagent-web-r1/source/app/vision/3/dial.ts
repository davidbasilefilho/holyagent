import type { Range } from "../../tide/plan"

// The geometry of the clock face, in the units of its drawing, whose middle is 0, 0. Angles are in
// degrees, clockwise from the top.

/** Half the side of the drawing. */
export const HALF = 322
/** The middle line of the ring, and its width. */
export const RING = 250
export const WIDTH = 46

/** The hours take the whole circle but for a small seam at the bottom, between night and morning. */
const SWEEP = 340
const FIRST = 190

export const angleOf = (minute: number, { from, to }: Range) =>
  FIRST + ((minute - from) / (to - from)) * SWEEP

export const pointAt = (radius: number, angle: number) => {
  const turn = (angle * Math.PI) / 180
  return [radius * Math.sin(turn), -radius * Math.cos(turn)] as const
}

/** An arc along the ring, clockwise from one angle to another. */
export const arc = (radius: number, from: number, to: number) => {
  const [x1, y1] = pointAt(radius, from)
  const [x2, y2] = pointAt(radius, to)
  return `M${x1} ${y1} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`
}

/** The outline of a piece of the ring. */
export const piece = (inner: number, outer: number, from: number, to: number) => {
  const large = to - from > 180 ? 1 : 0
  const [x1, y1] = pointAt(outer, from)
  const [x2, y2] = pointAt(outer, to)
  const [x3, y3] = pointAt(inner, to)
  const [x4, y4] = pointAt(inner, from)
  return `M${x1} ${y1} A${outer} ${outer} 0 ${large} 1 ${x2} ${y2} L${x3} ${y3} A${inner} ${inner} 0 ${large} 0 ${x4} ${y4} Z`
}

const wrap = (angle: number) => ((angle % 360) + 360) % 360

/** The shortest turn from one angle to another, between -180 and 180. */
export const shortestTurn = (from: number, to: number) => wrap(to - from + 180) - 180

/**
 * The minute under a point of the screen, or null when the point is off the ring. `turn` is how far
 * the ring is turned, and `slack` how far from the ring still counts, in drawing units.
 */
export const minuteUnder = (
  box: DOMRect,
  x: number,
  y: number,
  turn: number,
  { from, to }: Range,
  slack: number,
) => {
  const scale = (HALF * 2) / box.width
  const dx = (x - box.left - box.width / 2) * scale
  const dy = (y - box.top - box.height / 2) * scale
  if (Math.abs(Math.hypot(dx, dy) - RING) > slack) return null
  const angle = wrap((Math.atan2(dx, -dy) * 180) / Math.PI - turn - FIRST)
  // In the seam, the nearer end of the day.
  const along = angle > SWEEP ? (angle > (SWEEP + 360) / 2 ? 0 : SWEEP) : angle
  return from + (along / SWEEP) * (to - from)
}
