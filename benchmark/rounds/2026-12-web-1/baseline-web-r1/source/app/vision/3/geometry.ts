/**
 * The geometry of Ebb's dials. Both dials share one viewBox (1000 × 1000) and one orientation: midnight at
 * the bottom, 6:00 on the left, noon at the top, 18:00 on the right, so the day rises and sets like the sun.
 */
import type { CSSProperties } from "react"

import type { Category } from "../../../lib/tide"

export const SIZE = 1000
export const CENTER = SIZE / 2

/** Radii of the day dial, in viewBox units. */
export const R = {
  water: 280,
  wakeInner: 298,
  wakeOuter: 314,
  bandInner: 330,
  bandOuter: 418,
  tickInner: 428,
  tickOuter: 442,
  labels: 470,
  /** Points closer to the centre than this are not on the timeline. */
  dropInner: 236,
  dropOuter: 500,
} as const

/** Degrees clockwise from the top for a minute of the day; continuous past midnight (180 … 540). */
export function angleOf(minute: number): number {
  return minute / 4 + 180
}

export function polar(radius: number, degrees: number): { x: number; y: number } {
  const radians = (degrees * Math.PI) / 180
  return { x: CENTER + radius * Math.sin(radians), y: CENTER - radius * Math.cos(radians) }
}

const fix = (value: number) => Math.round(value * 100) / 100

/** A ring sector between two radii and two angles (degrees clockwise from the top). */
export function sectorPath(inner: number, outer: number, from: number, to: number): string {
  const sweep = Math.min(359.9, Math.max(0.01, to - from))
  const end = from + sweep
  const large = sweep > 180 ? 1 : 0
  const a = polar(outer, from)
  const b = polar(outer, end)
  const c = polar(inner, end)
  const d = polar(inner, from)
  return (
    `M${fix(a.x)} ${fix(a.y)}` +
    `A${outer} ${outer} 0 ${large} 1 ${fix(b.x)} ${fix(b.y)}` +
    `L${fix(c.x)} ${fix(c.y)}` +
    `A${inner} ${inner} 0 ${large} 0 ${fix(d.x)} ${fix(d.y)}Z`
  )
}

/** A full ring between two radii (two arcs with the even-odd rule). */
export function ringPath(inner: number, outer: number): string {
  const circle = (r: number) => `M${CENTER - r} ${CENTER}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`
  return circle(outer) + circle(inner)
}

/**
 * The minute of the day under a viewport point on a dial drawn in `rect`, or `null` when the point is outside
 * the ring between `inner` and `outer` (viewBox units).
 */
export function minuteAtPoint(
  rect: DOMRect,
  x: number,
  y: number,
  inner: number = R.dropInner,
  outer: number = R.dropOuter,
): number | null {
  const scale = rect.width / SIZE
  if (scale <= 0) return null
  const dx = (x - (rect.left + rect.width / 2)) / scale
  const dy = (y - (rect.top + rect.height / 2)) / scale
  const distance = Math.hypot(dx, dy)
  if (distance < inner || distance > outer) return null
  const degrees = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360
  return (((degrees - 180 + 360) % 360) / 360) * 1440
}

/** The tone of each category on the dials: sea colours, all on the aqua side of the palette. */
export const CATEGORY_TONE: Readonly<Record<Category, string>> = {
  focus: "#6fe3d6",
  meet: "#8ccff7",
  admin: "#b8cad6",
  life: "#a6e8c0",
}

/** Inline style that hands a category's tone to CSS as `--tone`. */
export function toneStyle(category: Category): CSSProperties {
  return { "--tone": CATEGORY_TONE[category] } as CSSProperties
}

/** A smooth path through points (Catmull-Rom as cubic Béziers). */
export function smoothPath(points: readonly { x: number; y: number }[]): string {
  if (points.length === 0) return ""
  const first = points[0]!
  let d = `M${fix(first.x)} ${fix(first.y)}`
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] ?? points[index]!
    const p1 = points[index]!
    const p2 = points[index + 1]!
    const p3 = points[index + 2] ?? p2
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    d += `C${fix(c1.x)} ${fix(c1.y)} ${fix(c2.x)} ${fix(c2.y)} ${fix(p2.x)} ${fix(p2.y)}`
  }
  return d
}

/** A gentle wave across `width` units with crests every `wavelength`, filled down to `depth`. */
export function wavePath(width: number, wavelength: number, amplitude: number, depth: number): string {
  let d = `M0 0Q${wavelength / 4} ${-amplitude} ${wavelength / 2} 0`
  for (let x = wavelength / 2; x < width; x += wavelength / 2) d += `T${x + wavelength / 2} 0`
  return `${d}V${depth}H0Z`
}
