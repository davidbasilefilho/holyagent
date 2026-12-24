import { DAY_END, DAY_START } from "../../lib/model"

// The ring holds the waking hours over 342 degrees. The night is the gap between midnight and six,
// at the bottom while the ring is not turned, so three in the afternoon is at the top.

const SWEEP = 342
const FIRST = 189
const DAY = DAY_END - DAY_START

/** Half the size of the drawing, whose middle is the origin. */
export const EDGE = 330
export const RING = { radius: 250, width: 60 }

/** The angle of a time of day, in degrees clockwise from the top. */
export const angleOf = (minutes: number) => FIRST + ((minutes - DAY_START) / DAY) * SWEEP

/** The time of day at an angle; the gap of the night belongs to the end it is closest to. */
export const timeAt = (degrees: number) => {
  const turned = (((degrees - FIRST) % 360) + 360) % 360
  if (turned > SWEEP) return turned > (SWEEP + 360) / 2 ? DAY_START : DAY_END
  return DAY_START + (turned / SWEEP) * DAY
}

/** The shortest way from one turn of the ring to another, in degrees. */
export const shortest = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180

const point = (radius: number, degrees: number) => {
  const angle = (degrees * Math.PI) / 180
  return `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`
}

/** An arc along a circle as an SVG path. */
export const arc = (radius: number, from: number, to: number) =>
  `M${point(radius, from)} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(radius, to)}`

/** The arc of a slot, with a hair of space at both ends, so neighbours stay apart. */
export const slotArc = (radius: number, start: number, minutes: number) =>
  arc(radius, angleOf(start) + 0.35, angleOf(start + minutes) - 0.35)
