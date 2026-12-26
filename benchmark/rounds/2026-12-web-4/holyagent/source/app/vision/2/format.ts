import { DAY_END, DAY_START, type Task, type TaskKind } from "../../tide/data"
import type { Focus } from "../../tide/store"
import { formatClockPadded, overlaps } from "../../tide/time"

/** A board-style length: "45M", "1H30", "2H00". Fixed-width numerals line these up. */
export function durationCode(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  return hours === 0 ? `${rest}M` : `${hours}H${String(rest).padStart(2, "0")}`
}

export type Tone = "go" | "late" | "board" | "quiet"

export interface BoardStatus {
  readonly word: string
  readonly tone: Tone
}

/**
 * The status a task shows on the board. Clock-based words only appear once the present moment is
 * known (`nowMinutes` is a number), so prerendered markup never depends on the build clock.
 */
export function boardStatus(
  task: Task,
  focus: Focus | null,
  nowMinutes: number | null,
): BoardStatus | null {
  if (focus !== null && focus.taskId === task.id) {
    return { word: focus.status === "running" ? "Boarding" : "Held", tone: "board" }
  }
  if (task.done) return { word: "Departed", tone: "quiet" }
  if (task.start === null) return { word: "Awaiting", tone: "quiet" }
  if (nowMinutes === null) return null
  return nowMinutes > task.start
    ? { word: "Delayed", tone: "late" }
    : { word: "On time", tone: "go" }
}

/**
 * Whether a scheduled task's slot is over at `nowMinutes`. False for an unscheduled task and
 * before the clock is known, so prerendered markup never depends on the build clock.
 */
export function slotOver(task: Task, nowMinutes: number | null): boolean {
  return nowMinutes !== null && task.start !== null && task.start + task.minutes <= nowMinutes
}

/** Latest start that still fits a task of `minutes` before the day ends, on the 15-minute grid. */
export function lastStart(minutes: number): number {
  return Math.max(DAY_START, Math.floor((DAY_END - minutes) / 15) * 15)
}

/** Snaps to the 15-minute grid and keeps the task inside the waking day. */
export function clampStart(start: number, minutes: number): number {
  const snapped = Math.round(start / 15) * 15
  return Math.min(lastStart(minutes), Math.max(DAY_START, snapped))
}

/** Scheduled, unfinished tasks other than `id` that a task at `start` would overlap. */
export function clashes(tasks: readonly Task[], id: string, start: number, minutes: number) {
  return tasks.filter(
    (task) =>
      task.id !== id &&
      !task.done &&
      task.start !== null &&
      overlaps(start, minutes, task.start, task.minutes),
  )
}

/** The words a screen reader hears for a planned slot, such as "09:00 to 10:30". */
export function slotWords(start: number, minutes: number): string {
  return `${formatClockPadded(start)} to ${formatClockPadded(start + minutes)}`
}

export const KIND_LABELS: Record<TaskKind, string> = {
  deep: "Deep work",
  admin: "Admin",
  meeting: "Meeting",
  personal: "Personal",
  errand: "Errand",
  health: "Health",
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "Sun 20 Dec" from an epoch time, in fixed English so it never depends on the locale. */
export function boardDate(epochMs: number): string {
  const date = new Date(epochMs)
  const weekday = WEEKDAYS[date.getDay()] ?? ""
  return `${weekday.slice(0, 3)} ${date.getDate()} ${MONTHS[date.getMonth()] ?? ""}`
}

/** Joins class names, skipping empty ones. */
export function cx(...names: readonly (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}
