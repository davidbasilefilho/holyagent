import { DAY_END, DAY_LENGTH, DAY_START } from "../../_tide/time"

// The geometry of the ring: eighteen waking hours over most of a circle, with a gap for the night.

/** Degrees the waking hours take; the rest of the circle is the night. */
export const SWEEP = 346

/** The ring's radii in the drawing's own units, where the whole dial is 720 wide. */
export const RING = { inner: 262, outer: 318 }

/** Degrees clockwise from the first hour. */
export const angleOf = (minute: number) => ((minute - DAY_START) / DAY_LENGTH) * SWEEP

/** The minute under an angle; within the night it is the nearer end of the day. */
export const minuteAt = (angle: number) => {
  const turned = ((angle % 360) + 360) % 360
  if (turned > SWEEP) return turned - SWEEP < (360 - SWEEP) / 2 ? DAY_END : DAY_START
  return DAY_START + (turned / SWEEP) * DAY_LENGTH
}

const point = (radius: number, degrees: number) => {
  const turn = (degrees * Math.PI) / 180
  return `${(radius * Math.sin(turn)).toFixed(2)} ${(-radius * Math.cos(turn)).toFixed(2)}`
}

/** A piece of the ring between two angles, with softly rounded corners. */
export const sector = (
  from: number,
  to: number,
  { inner, outer }: { readonly inner: number; readonly outer: number } = RING,
  corner = 9,
) => {
  const wide = to - from
  const degrees = (length: number, radius: number) => (length / radius) * (180 / Math.PI)
  const round = Math.min(corner, ((wide * Math.PI) / 180) * inner * 0.45, (outer - inner) / 2)
  const [out, into] = [degrees(round, outer), degrees(round, inner)]
  const large = wide > 180 ? 1 : 0
  return [
    `M${point(outer, from + out)}`,
    `A${outer} ${outer} 0 ${large} 1 ${point(outer, to - out)}`,
    `Q${point(outer, to)} ${point(outer - round, to)}`,
    `L${point(inner + round, to)}`,
    `Q${point(inner, to)} ${point(inner, to - into)}`,
    `A${inner} ${inner} 0 ${large} 0 ${point(inner, from + into)}`,
    `Q${point(inner, from)} ${point(inner + round, from)}`,
    `L${point(outer - round, from)}`,
    `Q${point(outer, from)} ${point(outer, from + out)}Z`,
  ].join("")
}

/** The piece of the ring a span of the day takes, a hair short so that neighbours stay apart. */
export const arcOf = (start: number, minutes: number) =>
  sector(angleOf(start) + 0.25, angleOf(start + minutes) - 0.25)
