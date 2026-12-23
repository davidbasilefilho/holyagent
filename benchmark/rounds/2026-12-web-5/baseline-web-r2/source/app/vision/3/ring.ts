import { DAY_END, DAY_START } from "../../tide/data"

/** The clock face: a ring that holds the waking hours, with a small gap between night and morning. */
export const SIZE = 640
export const CENTRE = SIZE / 2
export const RADIUS = 254
export const BAND = 40

const GAP = 14
const SWEEP = 360 - GAP

/** The angle of a time, in degrees clockwise from the top. */
export const angleOf = (minutes: number) =>
  GAP / 2 + ((minutes - DAY_START) / (DAY_END - DAY_START)) * SWEEP

/** The time at an angle: in the gap, the nearer end of the day. */
export const minutesAt = (angle: number) => {
  const turned = ((angle % 360) + 360) % 360
  const share = Math.max(0, Math.min(1, (turned - GAP / 2) / SWEEP))
  return DAY_START + share * (DAY_END - DAY_START)
}

/** Rounded, so the server and the browser write the same path. */
const round = (value: number) => Math.round(value * 100) / 100

export const pointAt = (angle: number, radius: number) => {
  const turn = ((angle - 90) * Math.PI) / 180
  return {
    x: round(CENTRE + radius * Math.cos(turn)),
    y: round(CENTRE + radius * Math.sin(turn)),
  }
}

/** An arc along the ring, as an open path to stroke. */
export const arcPath = (from: number, to: number, radius: number) => {
  const start = pointAt(from, radius)
  const end = pointAt(to, radius)
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${end.x} ${end.y}`
}

/** The outline of a piece of the ring. */
export const piecePath = (from: number, to: number, inner: number, outer: number) => {
  const large = to - from > 180 ? 1 : 0
  const [a, b, c, d] = [
    pointAt(from, outer),
    pointAt(to, outer),
    pointAt(to, inner),
    pointAt(from, inner),
  ]
  return `M ${a.x} ${a.y} A ${outer} ${outer} 0 ${large} 1 ${b.x} ${b.y} L ${c.x} ${c.y} A ${inner} ${inner} 0 ${large} 0 ${d.x} ${d.y} Z`
}

/** The turn nearest to `from` that looks the same as `to`, so the ring takes the short way round. */
export const nearestTurn = (from: number, to: number) => to + Math.round((from - to) / 360) * 360
