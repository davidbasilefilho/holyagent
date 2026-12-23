import { DAY_END, DAY_START } from "../../tide/time"

/** The ring is drawn in a square of this size; the first hour of the day is at its top. */
export const SIZE = 640
export const CENTRE = SIZE / 2
/** The radius of the middle of the band the tasks lie on, and how wide the band is. */
export const RADIUS = 248
export const BAND = 54

/** The angle of a time of day on the ring, in degrees clockwise from the first hour. */
export const angleOf = (minutes: number) => ((minutes - DAY_START) / (DAY_END - DAY_START)) * 360

/** The time of day at an angle on the ring. */
export const timeAt = (angle: number) =>
  DAY_START + ((((angle % 360) + 360) % 360) / 360) * (DAY_END - DAY_START)

/** Rounded, so the server and the browser write the same number. */
const tidy = (value: number) => Math.round(value * 100) / 100

export const pointAt = (angle: number, radius: number, centre = CENTRE) => {
  const radians = ((angle - 90) * Math.PI) / 180
  return {
    x: tidy(centre + radius * Math.cos(radians)),
    y: tidy(centre + radius * Math.sin(radians)),
  }
}

/** The path of an arc from one angle to another, clockwise. */
export const arc = (from: number, to: number, radius: number, centre = CENTRE) => {
  const start = pointAt(from, radius, centre)
  const end = pointAt(Math.min(to, from + 359.9), radius, centre)
  return `M${start.x} ${start.y}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${end.x} ${end.y}`
}

/** The outline of a piece of the band between two angles. */
export const segment = (from: number, to: number) => {
  const outer = RADIUS + BAND / 2
  const inner = RADIUS - BAND / 2
  const [a, b, c, d] = [
    pointAt(from, outer),
    pointAt(to, outer),
    pointAt(to, inner),
    pointAt(from, inner),
  ]
  const large = to - from > 180 ? 1 : 0
  return `M${a.x} ${a.y}A${outer} ${outer} 0 ${large} 1 ${b.x} ${b.y}L${c.x} ${c.y}A${inner} ${inner} 0 ${large} 0 ${d.x} ${d.y}Z`
}

/** The turn that brings `angle` to the top by the shorter way round from the turn `from`. */
export const turnTo = (from: number, angle: number) => {
  const difference = (((-angle - from) % 360) + 540) % 360
  return from + difference - 180
}
