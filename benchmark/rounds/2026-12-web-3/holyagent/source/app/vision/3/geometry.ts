/**
 * The geometry of the Nocturne dial: the day from 6:00 to 23:00 laid around one ring, starting at
 * the top and running clockwise. Everything is in SVG user units on a square view box.
 */

import { DAY_END, DAY_START, SLOT_MINUTES, formatClock, type Task } from "../../tide/data"

export const SIZE = 640
export const CENTER = SIZE / 2
/** Radius of the ring's center line. */
export const RING_R = 222
/** Thickness of the ring track and of a task arc. */
export const TRACK_W = 52
export const ARC_W = 44
/** Minutes the dial covers. */
export const SPAN = DAY_END - DAY_START
export const CIRCUMFERENCE = 2 * Math.PI * RING_R
/** Space left between two arcs that touch, in user units. */
export const ARC_GAP = 3.5
/** The shortest hit area along the ring, so a 15 minute arc stays easy to grab. */
export const MIN_HIT = 52
/** The dial ignores pointers closer to the center than this, in user units. */
export const INNER_DEAD_ZONE = 100
/** The dial ignores pointers farther from the center than this, in user units. */
export const OUTER_LIMIT = 330

/** Degrees clockwise from the top for a time in minutes after midnight. */
export function minutesToAngle(minutes: number): number {
  return ((minutes - DAY_START) / SPAN) * 360
}

/** The time at an angle clockwise from the top, wrapped into the day. */
export function angleToMinutes(angle: number): number {
  const wrapped = ((angle % 360) + 360) % 360
  return DAY_START + (wrapped / 360) * SPAN
}

/** Length along the ring of a span of minutes. */
export function arcLength(minutes: number): number {
  return (minutes / SPAN) * CIRCUMFERENCE
}

/** The point at `radius` and `angle` degrees clockwise from the top. */
export function polar(radius: number, angle: number): { x: number; y: number } {
  const rad = (angle * Math.PI) / 180
  return { x: CENTER + radius * Math.sin(rad), y: CENTER - radius * Math.cos(rad) }
}

/** The turn from `from` to `to` that is shortest, in degrees between -180 and 180. */
export function shortestTurn(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180
}

/**
 * The time under a pointer, or `null` when the pointer is not over the dial. `rotation` is how far
 * the dial is turned on screen.
 */
export function pointerMinutes(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  rotation: number,
): number | null {
  const scale = rect.width / SIZE
  const dx = clientX - (rect.left + rect.width / 2)
  const dy = clientY - (rect.top + rect.height / 2)
  const distance = Math.hypot(dx, dy) / scale
  if (distance < INNER_DEAD_ZONE || distance > OUTER_LIMIT) return null
  const screenAngle = (Math.atan2(dx, -dy) * 180) / Math.PI
  return angleToMinutes(screenAngle - rotation)
}

/** Rounds to the slot grid without clamping. */
export function snap(minutes: number): number {
  return Math.round(minutes / SLOT_MINUTES) * SLOT_MINUTES
}

/** "9:30 AM to 11:00 AM" for a task at `start`. */
export function describeSlot(start: number, minutes: number): string {
  return `${formatClock(start)} to ${formatClock(start + minutes)}`
}

/** "Overlaps Team stand-up" or "Overlaps Team stand-up and 1 more". */
export function describeConflicts(conflicts: readonly Task[]): string {
  const [first, ...rest] = conflicts
  if (!first) return ""
  return rest.length === 0
    ? `Overlaps ${first.title}`
    : `Overlaps ${first.title} and ${rest.length} more`
}
