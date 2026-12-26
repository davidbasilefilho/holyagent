import { DAY_LENGTH, DAY_START } from "../../tide/time"

/** The side of the ring's drawing, and its middle. */
export const SIZE = 640
export const MIDDLE = SIZE / 2

/** The radius of the middle of the ring's band, and how wide the band is. */
export const RADIUS = 238
export const BAND = 56

/** The degrees the night takes at the seam of the ring, between midnight and 06:00. */
const NIGHT = 18

const SWEEP = 360 - NIGHT

/** The angle of a minute of the day, in degrees clockwise from the top of an unturned ring. */
export const angleOf = (minute: number) => NIGHT / 2 + ((minute - DAY_START) / DAY_LENGTH) * SWEEP

/** The minute of the day at an angle of an unturned ring. */
export const minuteOfAngle = (angle: number) => {
  const turned = ((angle % 360) + 360) % 360
  return DAY_START + ((turned - NIGHT / 2) / SWEEP) * DAY_LENGTH
}

/** The point of the drawing at an angle and a distance from the middle. */
export const pointAt = (angle: number, radius: number) => {
  const radians = ((angle - 90) * Math.PI) / 180
  // Rounded, so the drawing is the same whatever computes it.
  const round = (value: number) => Math.round(value * 100) / 100
  return {
    x: round(MIDDLE + radius * Math.cos(radians)),
    y: round(MIDDLE + radius * Math.sin(radians)),
  }
}

/** A path along the ring from one angle to another. */
export const arc = (from: number, to: number, radius = RADIUS) => {
  const start = pointAt(from, radius)
  const end = pointAt(to, radius)
  const isLong = to - from > 180 ? 1 : 0
  return `M${start.x} ${start.y}A${radius} ${radius} 0 ${isLong} 1 ${end.x} ${end.y}`
}

/** The outline of a piece of the ring's band. */
export const sector = (from: number, to: number, inner: number, outer: number) => {
  const isLong = to - from > 180 ? 1 : 0
  const [a, b, c, d] = [
    pointAt(from, outer),
    pointAt(to, outer),
    pointAt(to, inner),
    pointAt(from, inner),
  ]
  return `M${a.x} ${a.y}A${outer} ${outer} 0 ${isLong} 1 ${b.x} ${b.y}L${c.x} ${c.y}A${inner} ${inner} 0 ${isLong} 0 ${d.x} ${d.y}Z`
}

/** The shortest turn from one angle to another, between -180 and 180 degrees. */
export const shortestTurn = (from: number, to: number) => {
  const turn = (((to - from) % 360) + 540) % 360
  return turn - 180
}
