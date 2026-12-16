/**
 * Geometry of the tide band: how minutes map to pixels, where a drop would land and the wording
 * for a stretch of the day. Pure helpers; nothing here touches the DOM.
 */

import {
  DAY_END,
  DAY_START,
  SLOT_MINUTES,
  clampStart,
  formatClock,
  overlapping,
  type Task,
} from "../../tide/data"

/** Pixels on the band for every minute of the day. */
export const PPM = 3
export const HOUR_PX = PPM * 60
export const BAND_WIDTH = (DAY_END - DAY_START) * PPM
/** Blocks narrower than this read their title sideways. */
export const COMPACT_PX = 60
/** Blocks narrower than this set their title a size smaller, so a word such as "November" fits. */
export const NARROW_PX = 110

export function xOf(minutes: number): number {
  return (minutes - DAY_START) * PPM
}

export function minutesAt(x: number): number {
  return DAY_START + x / PPM
}

/** "9:30 to 11:00 AM" when both ends share a half of the day, otherwise "11:30 AM to 12:15 PM". */
export function formatRange(start: number, end: number): string {
  const from = formatClock(start)
  const to = formatClock(end)
  return from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)} to ${to}` : `${from} to ${to}`
}

/** The hours that get a tick and a label on the band, from the first to the last full hour. */
export const HOURS: readonly number[] = Array.from(
  { length: Math.floor((DAY_END - DAY_START) / 60) + 1 },
  (_, index) => DAY_START + index * 60,
)

/** "9 AM" label for an hour mark. */
export function hourLabel(minutes: number): string {
  const text = formatClock(minutes)
  return text.replace(":00 ", " ")
}

/** Where a drop would land. */
export type Target =
  | {
      readonly kind: "band"
      /** The snapped start under the pointer or the keyboard preview. */
      readonly start: number
      /** Titles of the tasks the slot overlaps. */
      readonly blockedBy: readonly string[]
      /** The start the task really takes: `start` itself, or the closest free one. */
      readonly landing: number | null
    }
  | { readonly kind: "shelf" }
  | { readonly kind: "none" }

/** The closest free start to `start`, trying earlier and later in turn; `null` when none fits. */
export function nearestFreeStart(
  tasks: readonly Task[],
  start: number,
  minutes: number,
  ignoreId: string,
): number | null {
  for (let step = 0; step <= DAY_END - DAY_START; step += SLOT_MINUTES) {
    const later = clampStart(start + step, minutes)
    if (overlapping(tasks, later, minutes, ignoreId).length === 0) return later
    const earlier = clampStart(start - step, minutes)
    if (overlapping(tasks, earlier, minutes, ignoreId).length === 0) return earlier
  }
  return null
}

/** The band target for a task whose slot would begin near `rawStart`. */
export function bandTarget(
  tasks: readonly Task[],
  task: { readonly id: string; readonly minutes: number },
  rawStart: number,
): Target {
  const start = clampStart(rawStart, task.minutes)
  const hits = overlapping(tasks, start, task.minutes, task.id)
  return {
    kind: "band",
    start,
    blockedBy: hits.map((hit) => hit.title),
    landing: hits.length === 0 ? start : nearestFreeStart(tasks, start, task.minutes, task.id),
  }
}

export function sameTarget(a: Target, b: Target): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === "band" && b.kind === "band") {
    return (
      a.start === b.start && a.landing === b.landing && a.blockedBy.join() === b.blockedBy.join()
    )
  }
  return true
}

/** The sentence the preview and the live region use for a band target. */
export function describeTarget(target: Target, minutes: number): string {
  if (target.kind === "shelf") return "Back on the shelf"
  if (target.kind === "none") return "Not over the timeline"
  const range = formatRange(target.start, target.start + minutes)
  if (target.blockedBy.length === 0) return range
  const blocked = `${range}, overlaps ${target.blockedBy.join(" and ")}`
  return target.landing === null
    ? `${blocked}, and nothing is free`
    : `${blocked}, so it will land at ${formatClock(target.landing)}`
}
