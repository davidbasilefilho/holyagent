/**
 * The moon dial's geometry. The dial is drawn in a 1000 × 1000 view box centred on (500, 500).
 * The day runs clockwise: midnight at the bottom, 06:00 on the left, noon at the top, 18:00 on the
 * right, so the working day arcs over the top like the sun.
 */

import { MINUTES_IN_DAY } from "../../../lib/tide"

export const VIEW = 1000
export const C = VIEW / 2

/** Radii in view-box units. */
export const R = {
  numerals: 474,
  tickOuter: 452,
  tickMajor: 432,
  tickInner: 440,
  bandOuter: 424,
  bandInner: 304,
  trace: 286,
  moon: 196,
} as const

const TAU = Math.PI * 2

/** Angle of a minute of the day, in radians clockwise from the top. */
export function angleOf(minute: number): number {
  return (minute / MINUTES_IN_DAY) * TAU - Math.PI
}

/** Degrees clockwise from the top, for CSS rotations. */
export function degreesOf(minute: number): number {
  return (minute / MINUTES_IN_DAY) * 360 - 180
}

const fix = (value: number) => Math.round(value * 100) / 100

export function polar(radius: number, angle: number): readonly [number, number] {
  return [fix(C + radius * Math.sin(angle)), fix(C - radius * Math.cos(angle))]
}

const pt = (radius: number, angle: number) => polar(radius, angle).join(" ")

/** The minute of the day at an offset from the centre (screen axes: y grows downwards). */
export function minuteAt(dx: number, dy: number): number {
  const angle = Math.atan2(dx, -dy) // clockwise from the top, -π..π
  const minute = ((angle + Math.PI) / TAU) * MINUTES_IN_DAY
  return ((minute % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY
}

/** A circular arc along `radius` from `from` to `to` minutes, clockwise. */
export function arcPath(radius: number, from: number, to: number): string {
  const span = Math.max(0.01, to - from)
  if (span >= MINUTES_IN_DAY - 0.01) {
    const [x0, y0] = polar(radius, angleOf(from))
    const [x1, y1] = polar(radius, angleOf(from + MINUTES_IN_DAY / 2))
    return `M ${x0} ${y0} A ${radius} ${radius} 0 1 1 ${x1} ${y1} A ${radius} ${radius} 0 1 1 ${x0} ${y0}`
  }
  const a0 = angleOf(from)
  const a1 = angleOf(from + span)
  const large = span > MINUTES_IN_DAY / 2 ? 1 : 0
  return `M ${pt(radius, a0)} A ${radius} ${radius} 0 ${large} 1 ${pt(radius, a1)}`
}

/** A ring segment between two radii with softly rounded corners. */
export function sectorPath(inner: number, outer: number, from: number, to: number, corner = 9): string {
  const span = Math.max(0.5, to - from)
  const a0 = angleOf(from)
  const a1 = angleOf(from + span)
  const sweep = a1 - a0
  // Keep the rounding inside short segments and thin bands.
  const c = Math.max(0, Math.min(corner, (outer - inner) / 2 - 0.5, (sweep * inner) / 2 - 0.5))
  const dOut = c / outer
  const dIn = c / inner
  const large = span > MINUTES_IN_DAY / 2 ? 1 : 0
  return [
    `M ${pt(outer, a0 + dOut)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${pt(outer, a1 - dOut)}`,
    `Q ${pt(outer, a1)} ${pt(outer - c, a1)}`,
    `L ${pt(inner + c, a1)}`,
    `Q ${pt(inner, a1)} ${pt(inner, a1 - dIn)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${pt(inner, a0 + dIn)}`,
    `Q ${pt(inner, a0)} ${pt(inner + c, a0)}`,
    `L ${pt(outer - c, a0)}`,
    `Q ${pt(outer, a0)} ${pt(outer, a0 + dOut)}`,
    "Z",
  ].join(" ")
}

/**
 * The lit part of a waxing moon, lit from the right, as a path. `fraction` is 0 (new) to 1 (full).
 * Returns `null` when nothing is lit.
 */
export function moonPath(cx: number, cy: number, radius: number, fraction: number): string | null {
  const f = Math.min(1, Math.max(0, fraction))
  if (f < 0.004) return null
  if (f > 0.996) {
    return `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx} ${cy + radius} A ${radius} ${radius} 0 1 1 ${cx} ${cy - radius} Z`
  }
  const rx = fix(radius * Math.abs(1 - 2 * f))
  const sweep = f < 0.5 ? 0 : 1
  return `M ${cx} ${cy - radius} A ${radius} ${radius} 0 0 1 ${cx} ${cy + radius} A ${rx} ${radius} 0 0 ${sweep} ${cx} ${cy - radius} Z`
}

/** Where each lane of overlapping tasks sits inside the band. */
export function laneRadii(lane: number, lanes: number): { inner: number; outer: number } {
  const band = R.bandOuter - R.bandInner
  const width = Math.min(60, band / Math.max(1, lanes))
  const outer = R.bandOuter - lane * width
  return { inner: outer - width + 8, outer }
}
