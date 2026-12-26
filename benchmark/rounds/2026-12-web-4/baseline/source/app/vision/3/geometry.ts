/**
 * The geometry of the dial. One face covers the whole day; the waking hours (06:00 to 23:00) take
 * five sixths of the circle and the seven night hours are pressed into the last sixth, centred at
 * the top. Angles are degrees clockwise from twelve o'clock, unwrapped so that they grow
 * monotonically from midnight (−21.43°) to the next midnight (338.57°).
 */

import { DAY_MINUTES } from "../../../lib/tide/data"

export const WAKE_START = 6 * 60
export const WAKE_END = 23 * 60
const WAKE_DEG = 300
const NIGHT_DEG = 360 - WAKE_DEG
const NIGHT_MINUTES = DAY_MINUTES - (WAKE_END - WAKE_START)
/** The angle of 06:00; 23:00 sits at the mirror image, 360 minus this. */
const WAKE_ANGLE = NIGHT_DEG / 2

/** The angle of a minute of the day, 0 to 1440. */
export function angleOf(minute: number): number {
  const m = Math.min(DAY_MINUTES, Math.max(0, minute))
  if (m < WAKE_START) return -WAKE_ANGLE + ((m + DAY_MINUTES - WAKE_END) / NIGHT_MINUTES) * NIGHT_DEG
  if (m <= WAKE_END) return WAKE_ANGLE + ((m - WAKE_START) / (WAKE_END - WAKE_START)) * WAKE_DEG
  return 360 - WAKE_ANGLE + ((m - WAKE_END) / NIGHT_MINUTES) * NIGHT_DEG
}

/** The angle of midnight, where the day begins on the face. */
export const MIDNIGHT_ANGLE = angleOf(0)

/** The minute of the day at an angle (any angle; it is wrapped onto the face first). */
export function minuteAt(angle: number): number {
  let a = (((angle - MIDNIGHT_ANGLE) % 360) + 360) % 360
  a += MIDNIGHT_ANGLE
  if (a < WAKE_ANGLE) return ((a + WAKE_ANGLE) / NIGHT_DEG) * NIGHT_MINUTES - (DAY_MINUTES - WAKE_END)
  if (a <= 360 - WAKE_ANGLE) return WAKE_START + ((a - WAKE_ANGLE) / WAKE_DEG) * (WAKE_END - WAKE_START)
  return WAKE_END + ((a - (360 - WAKE_ANGLE)) / NIGHT_DEG) * NIGHT_MINUTES
}

export function isNight(minute: number): boolean {
  return minute < WAKE_START || minute >= WAKE_END
}

// ---------------------------------------------------------------------------------------------
// The band

export interface Band {
  readonly outer: number
  readonly inner: number
}

/** The ring's radii in the waking hours and at night, for a face of radius 500. */
export const DAY_BAND: Band = { outer: 428, inner: 352 }
export const NIGHT_BAND: Band = { outer: 420, inner: 378 }

/** How many degrees the band takes to narrow from day to night. */
const TAPER = 2

function smoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** 1 in the waking hours, 0 at night, easing between them across the boundary. */
function dayness(angle: number): number {
  const a = ((angle % 360) + 360) % 360
  const toBoundary = Math.min(Math.abs(a - WAKE_ANGLE), Math.abs(a - (360 - WAKE_ANGLE)))
  const inside = a >= WAKE_ANGLE && a <= 360 - WAKE_ANGLE
  const signed = inside ? toBoundary : -toBoundary
  return smoothstep((signed + TAPER) / (2 * TAPER))
}

/** The ring's radii at an angle, for a given day band and night band. */
export function bandAt(angle: number, day: Band = DAY_BAND, night: Band = NIGHT_BAND): Band {
  const k = dayness(angle)
  return {
    outer: night.outer + (day.outer - night.outer) * k,
    inner: night.inner + (day.inner - night.inner) * k,
  }
}

// ---------------------------------------------------------------------------------------------
// Paths

/** A point at a radius and angle, rounded so server and browser print the same figures. */
export function polar(radius: number, angle: number): readonly [number, number] {
  const rad = (angle * Math.PI) / 180
  const round = (value: number) => Math.round(value * 100) / 100 + 0
  return [round(radius * Math.sin(rad)), round(-radius * Math.cos(rad))]
}

function pt(radius: number, angle: number): string {
  const [x, y] = polar(radius, angle)
  return `${x.toFixed(2)} ${y.toFixed(2)}`
}

export interface BandOptions {
  readonly day?: Band
  readonly night?: Band
  /** Units to pull both edges in from the band. */
  readonly inset?: number
  /** Units to push both edges out beyond the band (for generous hit areas). */
  readonly outset?: number
}

/** An annular sector between two angles following the band, sampled finely. */
export function sectorPath(a0: number, a1: number, options: BandOptions = {}): string {
  const { day = DAY_BAND, night = NIGHT_BAND, inset = 0, outset = 0 } = options
  if (a1 <= a0) return ""
  const steps = Math.max(2, Math.ceil((a1 - a0) / 0.75))
  const outer: string[] = []
  const inner: string[] = []
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps
    const band = bandAt(a, day, night)
    outer.push(pt(band.outer - inset + outset, a))
    inner.push(pt(band.inner + inset - outset, a))
  }
  inner.reverse()
  return `M${outer.join("L")}L${inner.join("L")}Z`
}

/** A closed edge of the ring (outer or inner), following the band all the way round. */
export function ringEdge(which: "outer" | "inner", options: BandOptions = {}): string {
  const { day = DAY_BAND, night = NIGHT_BAND, outset = 0 } = options
  const points: string[] = []
  for (let a = 0; a < 360; a += 0.75) {
    const band = bandAt(a, day, night)
    points.push(pt(which === "outer" ? band.outer + outset : band.inner - outset, a))
  }
  return `M${points.join("L")}Z`
}

/** The sector of a span of minutes, with a hairline seam trimmed from each end. */
export function spanPath(start: number, end: number, options: BandOptions & { seam?: number } = {}): string {
  const seam = options.seam ?? 0.35
  const a0 = angleOf(start)
  const a1 = angleOf(end)
  const trim = Math.min(seam, (a1 - a0) / 4)
  return sectorPath(a0 + trim, a1 - trim, options)
}

/** A circular arc along a radius between two angles (for stroked centrelines). */
export function circleArc(radius: number, a0: number, a1: number): string {
  const large = a1 - a0 > 180 ? 1 : 0
  return `M${pt(radius, a0)}A${radius} ${radius} 0 ${large} 1 ${pt(radius, a1)}`
}

/** The radius halfway through the day band. */
export const MID_RADIUS = (DAY_BAND.outer + DAY_BAND.inner) / 2

// ---------------------------------------------------------------------------------------------
// Pointer

/** Where a client point lies on a dial element, in face units (radius 500) and degrees. */
export function pointerOnDial(
  element: Element,
  x: number,
  y: number,
): { readonly radius: number; readonly angle: number } {
  const rect = element.getBoundingClientRect()
  const scale = 1000 / rect.width
  const dx = (x - (rect.left + rect.width / 2)) * scale
  const dy = (y - (rect.top + rect.height / 2)) * scale
  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI
  return { radius: Math.hypot(dx, dy), angle }
}
