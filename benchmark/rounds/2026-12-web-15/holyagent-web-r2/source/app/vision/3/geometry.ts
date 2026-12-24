import { DAY_END, DAY_START } from "../../tide/data"

/** The angle of a time on the ring in degrees: six in the morning is the top, going clockwise. */
export const angleOf = (minutes: number) => ((minutes - DAY_START) / (DAY_END - DAY_START)) * 360

export const minuteOf = (angle: number) =>
  DAY_START + ((((angle % 360) + 360) % 360) / 360) * (DAY_END - DAY_START)

/** The point at an angle and a radius from the middle. Rounded, so server and browser agree. */
export const pointAt = (angle: number, radius: number) => {
  const turn = (angle * Math.PI) / 180
  return {
    x: Math.round(Math.sin(turn) * radius * 100) / 100,
    y: Math.round(-Math.cos(turn) * radius * 100) / 100,
  }
}

/** An arc along the ring from one angle to another. */
export const arc = (from: number, to: number, radius: number) => {
  const start = pointAt(from, radius)
  const end = pointAt(Math.min(to, from + 359.99), radius)
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${end.x} ${end.y}`
}

/** The outline of a piece of the ring between two radii. */
export const piece = (from: number, to: number, inner: number, outer: number) => {
  const back = pointAt(from, inner)
  const end = pointAt(to, inner)
  const large = to - from > 180 ? 1 : 0
  return `${arc(from, to, outer)} L ${end.x} ${end.y} A ${inner} ${inner} 0 ${large} 0 ${back.x} ${back.y} Z`
}

/** The angle nearest to `from` that shows the ring as `to` does, so a turn takes the short way. */
export const nearestTurn = (from: number, to: number) => {
  const gap = (((to - from) % 360) + 540) % 360
  return from + gap - 180
}
