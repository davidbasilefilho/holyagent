import { type TagId, TAG_LABEL, type Task, formatClock, formatDuration } from "../../../lib/tide"

/** One 15-minute row of the grid, in px. Four rows make an hour square of the pad. */
export const ROW_PX = 20
export const PX_PER_MIN = ROW_PX / 15
export const HOUR_PX = ROW_PX * 4
export const TRACK_PX = HOUR_PX * 24

/** The pencil each kind of task is written in, and the pattern of its rule (so colour is never alone). */
export const KIND_RULE: Readonly<Record<TagId, "solid" | "double" | "dashed" | "dotted">> = {
  deep: "solid",
  meet: "double",
  admin: "dashed",
  life: "dotted",
}

export const kindLabel = (tag: TagId) => TAG_LABEL[tag]

/** "deep work", "meeting": the label as it reads inside a sentence. */
export const kindWord = (tag: TagId) => TAG_LABEL[tag].toLowerCase()

export const minutesOf = (ms: number) => Math.floor(Math.max(0, ms) / 60_000)

/** The accessible name of a block on the timeline. */
export function describeBlock(task: Task, focusedMin: number, timer: "running" | "paused" | null): string {
  const start = task.start ?? 0
  const parts = [
    `${formatClock(start)} to ${formatClock(start + task.duration)}`,
    task.title,
    kindWord(task.tag),
    `${focusedMin} of ${task.duration} minutes focused`,
  ]
  if (task.done) parts.push("done")
  if (timer === "running") parts.push("focus running")
  if (timer === "paused") parts.push("focus paused")
  return parts.join(", ")
}

export function describeNote(task: Task): string {
  return `${task.title}, ${kindWord(task.tag)}, ${formatDuration(task.duration)}${task.done ? ", done" : ""}`
}

/** "Wednesday 16 December" */
export function formatLongDate(epochMs: number): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(epochMs)
}

/** "7 Dec" */
export function formatShortDate(epochMs: number): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(epochMs)
}

/** Monday of the week before the one `epochMs` falls in, at local midnight. */
export function previousMonday(epochMs: number): number {
  const date = new Date(epochMs)
  date.setHours(0, 0, 0, 0)
  const sinceMonday = (date.getDay() + 6) % 7
  date.setDate(date.getDate() - sinceMonday - 7)
  return date.getTime()
}

export function addDays(epochMs: number, days: number): number {
  const date = new Date(epochMs)
  date.setDate(date.getDate() + days)
  return date.getTime()
}
