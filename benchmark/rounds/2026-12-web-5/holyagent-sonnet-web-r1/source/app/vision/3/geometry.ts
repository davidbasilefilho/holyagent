import { DAY_LENGTH, DAY_START } from "../../tide/model"

// The clock face: a ring of 340 degrees for the waking hours and a gap of 20 for the night, in a
// drawing of 640 by 640. Angles are degrees clockwise from the top.

export const SIZE = 640
/** What is cut off around the ring, so it fills its column. */
export const MARGIN = 14
export const CENTRE = SIZE / 2
export const RING = 264
export const BAND = 54
const SWEEP = 340

export const angleOf = (minutes: number) =>
  -SWEEP / 2 + ((minutes - DAY_START) / DAY_LENGTH) * SWEEP

export const minutesAt = (angle: number) => DAY_START + ((angle + SWEEP / 2) / SWEEP) * DAY_LENGTH

/** Brings an angle into the half turn either side of the top. */
export const wrap = (angle: number) => ((((angle + 180) % 360) + 360) % 360) - 180

const round = (value: number) => Math.round(value * 100) / 100

const point = (angle: number, radius: number) => {
  const turn = ((angle - 90) * Math.PI) / 180
  return `${round(CENTRE + radius * Math.cos(turn))} ${round(CENTRE + radius * Math.sin(turn))}`
}

/** A stroke along the ring from one angle to another. */
export const arcPath = (from: number, to: number, radius: number) =>
  `M ${point(from, radius)} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, radius)}`

/** The outline of a piece of the ring. */
export const sectorPath = (from: number, to: number, inner: number, outer: number) => {
  const large = to - from > 180 ? 1 : 0
  return `M ${point(from, outer)} A ${outer} ${outer} 0 ${large} 1 ${point(to, outer)} L ${point(to, inner)} A ${inner} ${inner} 0 ${large} 0 ${point(from, inner)} Z`
}
