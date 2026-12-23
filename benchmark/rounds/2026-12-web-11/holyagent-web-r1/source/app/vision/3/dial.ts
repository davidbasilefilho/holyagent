import { clamp, DAY_END, DAY_MINUTES, DAY_START } from "../../tide/model"

// The geometry of the ring. The waking hours take 340 degrees, clockwise from just past the bottom;
// the 20 degrees that are left over are the night. Angles count clockwise from the top.

const FIRST = 190
const SWEEP = 340

export const RADIUS = 250
export const BAND = 40
/** The width and height of the drawing, with the ring in its middle and room for the hours. */
export const FACE = 616

export const angleOf = (minute: number) => FIRST + ((minute - DAY_START) / DAY_MINUTES) * SWEEP

/** The minute of the day at an angle of the ring. An angle in the night is the nearer end. */
export const minuteAt = (angle: number) => {
  const turned = (((angle - FIRST) % 360) + 360) % 360
  if (turned > SWEEP + (360 - SWEEP) / 2) return DAY_START
  return clamp(DAY_START + (turned / SWEEP) * DAY_MINUTES, DAY_START, DAY_END)
}

/** A point on a circle, with its digits fixed so the server and the browser write the same path. */
export const point = (radius: number, angle: number) => {
  const radians = (angle * Math.PI) / 180
  return [
    (radius * Math.sin(radians)).toFixed(2),
    (-radius * Math.cos(radians)).toFixed(2),
  ] as const
}

/** An arc along the ring from one angle to another. */
export const arc = (radius: number, from: number, to: number) =>
  `M${point(radius, from).join()} A${radius},${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(radius, to).join()}`

/** The outline of a stretch of the ring. */
export const sector = (radius: number, band: number, from: number, to: number) => {
  const large = to - from > 180 ? 1 : 0
  const outer = radius + band / 2
  const inner = radius - band / 2
  return `M${point(outer, from).join()} A${outer},${outer} 0 ${large} 1 ${point(outer, to).join()} L${point(inner, to).join()} A${inner},${inner} 0 ${large} 0 ${point(inner, from).join()} Z`
}
