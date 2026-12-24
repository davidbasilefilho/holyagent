import { DAY_END, DAY_START } from "../../tide/data"

// The geometry of the ring. Angles are in degrees, clockwise from the top; the centre is 0, 0.

/** The night between midnight and six, left open where the day's ends meet. */
export const NIGHT = 20
const SPAN = 360 - NIGHT
const DAY = DAY_END - DAY_START

/** The angle of a minute of the day on a ring that has not turned. */
export const angleOf = (minute: number) => ((minute - DAY_START) / DAY) * SPAN + NIGHT / 2 - 180

/** The minute of the day at an angle, or null in the night. */
export const minuteOf = (angle: number) => {
  const turned = (((angle + 180 - NIGHT / 2) % 360) + 360) % 360
  if (turned <= SPAN) return DAY_START + (turned / SPAN) * DAY
  // Half of the night belongs to the late evening, half to the early morning.
  return turned - SPAN < NIGHT / 2 ? DAY_END : DAY_START
}

/** The point at an angle and a distance from the centre. */
export const pointAt = (angle: number, radius: number) => {
  const radians = ((angle - 90) * Math.PI) / 180
  const round = (value: number) => Math.round(value * 1000) / 1000
  return { x: round(Math.cos(radians) * radius), y: round(Math.sin(radians) * radius) }
}

/** An arc between two angles, as the path of its middle line. */
export const arc = (from: number, to: number, radius: number) => {
  const start = pointAt(from, radius)
  const end = pointAt(to, radius)
  return `M${start.x} ${start.y}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${end.x} ${end.y}`
}

/** The turn from one angle to another that is the shortest way round. */
export const shortest = (from: number, to: number) => {
  const turn = (((to - from) % 360) + 540) % 360
  return from + turn - 180
}
