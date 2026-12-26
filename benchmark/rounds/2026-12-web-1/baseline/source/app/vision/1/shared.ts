import type { CSSProperties } from "react"

import { SNAP_MINUTES, type Category, type Task, type TimelineWindow } from "../../../lib/tide"

/** The printer's mark that stands for each category, in place of a colour. */
export const MARK: Readonly<Record<Category, string>> = {
  focus: "¶",
  meet: "§",
  admin: "†",
  life: "◊",
}

/** Joins class names, skipping empty ones. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}

/** CSS custom properties as a style object. */
export function vars(values: Record<string, string | number>): CSSProperties {
  return values as CSSProperties
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"]

/** `Seven`, `Twelve`, `14`: a count as a headline writes it. */
export function countWord(count: number): string {
  return WORDS[count] ?? String(count)
}

/** `26½ hours`, `1 hour`, `45 minutes`: minutes as a headline rounds them, to the half hour. */
export function hoursPhrase(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} minutes`
  const halves = Math.round(minutes / 30)
  const whole = Math.floor(halves / 2)
  const half = halves % 2 === 1
  if (whole === 1 && !half) return "1 hour"
  return `${whole}${half ? "½" : ""} hours`
}

/** `62%`: a share as a whole percentage. */
export function percent(share: number): string {
  return `${Math.round(share * 100)}%`
}

/** The edition of the paper by the time of day. */
export function editionName(minute: number): string {
  if (minute < 12 * 60) return "Morning edition"
  if (minute < 17 * 60) return "Afternoon edition"
  return "Evening edition"
}

/** The day of the year, 1-based, for the masthead's issue number. */
export function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 1)
  return Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - start.getTime()) / 86_400_000) + 1
}

/**
 * The first start, on the quarter hour from `from`, where a task of `duration` minutes fits without
 * overlapping another scheduled task, or `null` when the rest of the window is full.
 */
export function nextFreeSlot(
  tasks: readonly Task[],
  duration: number,
  from: number,
  window: TimelineWindow,
  ignoreId?: string,
): number | null {
  const busy = tasks
    .filter((task): task is Task & { start: number } => task.start !== null && task.id !== ignoreId)
    .map((task) => [task.start, task.start + task.duration] as const)
  let start = Math.max(window.start, Math.ceil(from / SNAP_MINUTES) * SNAP_MINUTES)
  while (start + duration <= window.end) {
    const end = start + duration
    const clash = busy.find(([a, b]) => a < end && b > start)
    if (clash === undefined) return start
    start = Math.ceil(clash[1] / SNAP_MINUTES) * SNAP_MINUTES
  }
  return null
}
