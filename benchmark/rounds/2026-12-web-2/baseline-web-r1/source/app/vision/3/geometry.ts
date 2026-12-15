import { DAY_END, DAY_START, type TagId } from "../../../lib/tide"

/**
 * The geometry of the 24-hour dial, in a 1000 × 1000 view box. Noon sits at
 * the top, midnight at the bottom, and the day runs clockwise: morning climbs
 * the left side, evening falls down the right.
 */

export const C = 500
export const FULL = 1440

/** Degrees clockwise from the top for a minute of the day. */
export function minuteToDeg(minute: number): number {
  return (minute - 720) / 4
}

/** A point on a circle of radius `r` at `deg` degrees clockwise from the top. */
export function polar(r: number, deg: number): readonly [number, number] {
  const rad = (deg * Math.PI) / 180
  return [C + r * Math.sin(rad), C - r * Math.cos(rad)]
}

/** The rotation that puts the start of a circle's stroke (3 o'clock) at `minute`. */
export function ringRotation(minute: number): number {
  return minute / 4 - 270
}

/** An SVG arc path along radius `r` from one minute to another. */
export function arcPath(r: number, start: number, end: number): string {
  const span = Math.max(0.5, Math.min(FULL - 0.5, end - start))
  const [x1, y1] = polar(r, minuteToDeg(start))
  const [x2, y2] = polar(r, minuteToDeg(start + span))
  const large = span / 4 > 180 ? 1 : 0
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

/**
 * The raw minute under a point, given its offset from the dial's center. The
 * night between midnight and six snaps to whichever end of the day is nearer.
 */
export function offsetToMinute(dx: number, dy: number): number {
  const deg = (Math.atan2(dx, -dy) * 180) / Math.PI
  const minute = 720 + deg * 4
  if (minute >= DAY_START) return minute
  return minute < (DAY_START / 2) ? DAY_END + minute : DAY_START
}

/** Radius and stroke width of a lane among `lanes` side-by-side tasks. */
export function laneGeometry(lane: number, lanes: number): { r: number; width: number } {
  const outer = 414
  const band = 122
  const gap = 6
  const width = Math.min(36, (band - (lanes - 1) * gap) / lanes)
  return { r: outer - width / 2 - lane * (width + gap), width }
}

export const TAG_COLOR: Readonly<Record<TagId, string>> = {
  deep: "#9db4ff",
  meet: "#ff9ec7",
  admin: "#86e0cc",
  learn: "#cdabff",
  life: "#ffc79a",
}

export const GOLD = "#f2c14e"
