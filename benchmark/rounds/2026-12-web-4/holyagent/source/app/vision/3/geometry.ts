import { DAY_END, DAY_START } from "../../tide/data"

/**
 * The dial's geometry. Angles are degrees clockwise from the top of the face, on a monotone scale
 * that starts at midnight (157.5) and ends at the next midnight (517.5). The waking hours (07:00 to
 * 23:00) take 300 degrees across the top; the eight night hours share the remaining 60 at the
 * bottom, on a narrower, recessed band.
 */
export const WAKE_DEG = 300
export const NIGHT_DEG = 60
const NIGHT_MINUTES = 1440 - (DAY_END - DAY_START)

/** Where the waking band begins and ends on the monotone angle scale. */
export const WAKE_FROM = 180 + (360 - WAKE_DEG) / 2 // 210, at 07:00
export const WAKE_TO = WAKE_FROM + WAKE_DEG // 510, at 23:00
export const MIDNIGHT = WAKE_FROM - (DAY_START / NIGHT_MINUTES) * NIGHT_DEG // 157.5

export interface Band {
  readonly mid: number
  readonly width: number
}

/** The two bands of a face drawn in a box of `size` user units. */
export function bands(size: number): { readonly wake: Band; readonly night: Band } {
  const k = size / 1000
  return {
    wake: { mid: 380 * k, width: 100 * k },
    night: { mid: 380 * k, width: 56 * k },
  }
}

/** The monotone angle of a time of day, in minutes after midnight (0 to 1440). */
export function angleOf(minutes: number): number {
  const m = Math.min(1440, Math.max(0, minutes))
  if (m < DAY_START) return MIDNIGHT + (m / NIGHT_MINUTES) * NIGHT_DEG
  if (m <= DAY_END) return WAKE_FROM + ((m - DAY_START) / (DAY_END - DAY_START)) * WAKE_DEG
  return WAKE_TO + ((m - DAY_END) / NIGHT_MINUTES) * NIGHT_DEG
}

/** The time of day at an angle in degrees clockwise from the top (any value). */
export function minutesAt(degrees: number): number {
  const wrapped = ((degrees % 360) + 360) % 360
  const a = wrapped < MIDNIGHT ? wrapped + 360 : wrapped
  if (a < WAKE_FROM) return ((a - MIDNIGHT) / NIGHT_DEG) * NIGHT_MINUTES
  if (a <= WAKE_TO) return DAY_START + ((a - WAKE_FROM) / WAKE_DEG) * (DAY_END - DAY_START)
  return DAY_END + ((a - WAKE_TO) / NIGHT_DEG) * NIGHT_MINUTES
}

export function point(c: number, r: number, degrees: number): readonly [number, number] {
  const rad = (degrees * Math.PI) / 180
  return [round(c + r * Math.sin(rad)), round(c - r * Math.cos(rad))]
}

/** Keeps path data short and identical between the server and the browser. */
function round(value: number): number {
  return Math.round(value * 100) / 100
}

/** A clockwise circular arc from `a0` to `a1` (degrees, a1 > a0) at radius `r`. */
export function arcPath(c: number, r: number, a0: number, a1: number): string {
  const [x0, y0] = point(c, r, a0)
  const [x1, y1] = point(c, r, a1)
  const large = a1 - a0 > 180 ? 1 : 0
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`
}

/** A closed ring sector between radii `r0` and `r1`, for outlines. */
export function sectorPath(c: number, r0: number, r1: number, a0: number, a1: number): string {
  const [ox0, oy0] = point(c, r1, a0)
  const [ox1, oy1] = point(c, r1, a1)
  const [ix1, iy1] = point(c, r0, a1)
  const [ix0, iy0] = point(c, r0, a0)
  const large = a1 - a0 > 180 ? 1 : 0
  return [
    `M ${ox0} ${oy0}`,
    `A ${r1} ${r1} 0 ${large} 1 ${ox1} ${oy1}`,
    `L ${ix1} ${iy1}`,
    `A ${r0} ${r0} 0 ${large} 0 ${ix0} ${iy0}`,
    "Z",
  ].join(" ")
}

export interface Segment {
  readonly a0: number
  readonly a1: number
  readonly band: "wake" | "night"
}

/**
 * The angles a span of the day is drawn between. `inset` trims the outer ends in degrees, leaving a
 * hairline gap between neighbouring tasks; a span shorter than `minSpan` degrees once trimmed is
 * drawn `minSpan` long around its middle, so a five-minute task stays visible on either band.
 */
export function arcSpan(
  start: number,
  end: number,
  inset = 0,
  minSpan = 0,
): readonly [number, number] {
  const a0 = angleOf(start)
  const a1 = angleOf(Math.min(1440, end))
  if (a1 - a0 - 2 * inset >= minSpan) return [a0 + inset, a1 - inset]
  const from = Math.min(Math.max(MIDNIGHT, (a0 + a1) / 2 - minSpan / 2), MIDNIGHT + 360 - minSpan)
  return [from, from + minSpan]
}

/**
 * The part of a task's arc already swept, `share` (0 to 1) of the way through it. Along a drawn arc
 * that was lengthened to `minSpan` the share is read along the arc itself.
 */
export function sweptSegments(
  start: number,
  minutes: number,
  share: number,
  inset = 0,
  minSpan = 0,
): Segment[] {
  const [from, to] = arcSpan(start, start + minutes, inset, minSpan)
  const lengthened = angleOf(start + minutes) - angleOf(start) - 2 * inset < minSpan
  const sweptTo = lengthened ? from + share * (to - from) : angleOf(start + share * minutes) - inset
  return splitAngles(from, sweptTo)
}

/** The pieces of a span of the day; see `arcSpan` for `inset` and `minSpan`. */
export function segments(start: number, end: number, inset = 0, minSpan = 0): Segment[] {
  const [from, to] = arcSpan(start, end, inset, minSpan)
  return splitAngles(from, to)
}

/** Splits an angle range where it crosses from night to day or back, so each piece has its band. */
function splitAngles(from: number, to: number): Segment[] {
  if (to <= from) return []
  const cuts = [MIDNIGHT, WAKE_FROM, WAKE_TO, MIDNIGHT + 360]
  const pieces: Segment[] = []
  for (let i = 0; i < cuts.length - 1; i += 1) {
    const lo = Math.max(from, cuts[i] ?? 0)
    const hi = Math.min(to, cuts[i + 1] ?? 0)
    if (hi > lo) pieces.push({ a0: lo, a1: hi, band: i === 1 ? "wake" : "night" })
  }
  return pieces
}

/**
 * The time of day under a pointer on the dial drawn in `svg`, or null when the pointer is not on
 * or near the rim (inside the open face, or off the dial).
 */
export function minutesAtPoint(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): number | null {
  const rect = svg.getBoundingClientRect()
  if (rect.width === 0) return null
  const x = ((clientX - rect.left) / rect.width) * 1000 - 500
  const y = ((clientY - rect.top) / rect.height) * 1000 - 500
  const r = Math.hypot(x, y)
  if (r < 240 || r > 540) return null
  return minutesAt((Math.atan2(x, -y) * 180) / Math.PI)
}

/** The latest start that still lets a task of `length` minutes end by 24:00. */
export function latestStart(length: number): number {
  return Math.max(0, 1440 - length)
}

/** A start on the 15-minute grid that keeps a task of `length` minutes inside the day. */
export function clampStart(minutes: number, length: number): number {
  const latest = Math.floor(latestStart(length) / 15) * 15
  return Math.min(latest, Math.max(0, Math.round(minutes / 15) * 15))
}
