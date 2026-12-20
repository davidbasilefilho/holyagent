/**
 * How the departures board reads the shared day: which service is boarding, which are still due,
 * which have departed, and the small fixed set of statuses the board can show.
 */

import { DAY_MINUTES, QUARTER, type ReviewStatus, type Task } from "../../../lib/tide/data"
import { clock24, durationLong } from "../../../lib/tide/format"
import { overlaps, type Timer } from "../../../lib/tide/store"

export type Status = "ontime" | "delayed" | "boarding" | "hold" | "departed" | "arrived" | "cancelled"

export const STATUS_WORD: Record<Status, string> = {
  ontime: "ON TIME",
  delayed: "DELAYED",
  boarding: "BOARDING",
  hold: "HOLD",
  departed: "DEPARTED",
  arrived: "ARRIVED",
  cancelled: "CANCELLED",
}

export const REVIEW_STATUS: Record<ReviewStatus, Status> = {
  "on time": "ontime",
  delayed: "delayed",
  cancelled: "cancelled",
}

/** Minutes after its time before a service that has not boarded counts as delayed. */
const GRACE = 5

export type Scheduled = Task & { readonly start: number }

export function statusOf(task: Scheduled, timer: Timer | null, nowMin: number): Status {
  if (timer?.taskId === task.id) return timer.startedAt === null ? "hold" : "boarding"
  if (task.done) return "arrived"
  if (task.start + task.duration <= nowMin) return "departed"
  if (task.start + GRACE <= nowMin) return "delayed"
  return "ontime"
}

export interface Board {
  /** The service held in the boarding band: the one in focus, or the next one due. */
  readonly band: Scheduled | null
  readonly bandStatus: Status | null
  /** Services still to leave, in time order, without the band's. */
  readonly due: readonly { task: Scheduled; status: Status }[]
  /** Services that have left: done, or past their time. */
  readonly departed: readonly { task: Scheduled; status: Status }[]
}

export function readBoard(tasks: readonly Task[], timer: Timer | null, nowMin: number): Board {
  const all = tasks
    .filter((task): task is Scheduled => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
    .map((task) => ({ task, status: statusOf(task, timer, nowMin) }))
  const departed = all.filter((row) => row.status === "departed" || row.status === "arrived")
  const live = all.filter((row) => row.status !== "departed" && row.status !== "arrived")
  const focused = timer ? live.find((row) => row.task.id === timer.taskId) : undefined
  const band = focused ?? live[0] ?? null
  return {
    band: band?.task ?? null,
    bandStatus: band?.status ?? null,
    due: live.filter((row) => row !== band),
    departed,
  }
}

// ---------------------------------------------------------------------------------------------
// Board formats: every numeral sits in a fixed cell, so the strings have fixed lengths.

/** "1H30", " 45M", "2H00" — four cells, right aligned. */
export function dur4(minutes: number): string {
  const whole = Math.round(minutes)
  if (whole < 60) return `${whole}M`.padStart(4, " ")
  return `${Math.floor(whole / 60)}H${String(whole % 60).padStart(2, "0")}`
}

/** Minutes as a right-aligned number of `cells` cells. */
export function num(value: number, cells: number): string {
  return String(Math.max(0, Math.round(value))).padStart(cells, " ")
}

export function span(task: Scheduled): string {
  return `${clock24(task.start)} to ${clock24(task.start + task.duration)}`
}

export function describeService(task: Scheduled, status: Status): string {
  return `${task.title}, ${span(task)}, ${durationLong(task.duration)}, ${STATUS_WORD[status].toLowerCase()}`
}

// ---------------------------------------------------------------------------------------------
// Moving a service with the keyboard: steps skip over occupied slots.

/** The earliest start the board offers: the present quarter-hour. */
export function firstSlot(nowMin: number): number {
  return Math.floor(nowMin / QUARTER) * QUARTER
}

export function fits(tasks: readonly Task[], start: number, duration: number, id: string): boolean {
  return start >= 0 && start + duration <= DAY_MINUTES && !overlaps(tasks, start, duration, id)
}

/** The next free start from `from` in a direction, first jumping by `jump`, then by quarters. */
export function stepFree(
  tasks: readonly Task[],
  id: string,
  duration: number,
  from: number,
  direction: 1 | -1,
  jump: number,
  floor: number,
): number | null {
  for (let at = from + direction * jump; at >= floor && at + duration <= DAY_MINUTES; at += direction * QUARTER) {
    if (fits(tasks, at, duration, id)) return at
  }
  return null
}

/** The first or last free start of the rest of the day. */
export function edgeFree(
  tasks: readonly Task[],
  id: string,
  duration: number,
  edge: "first" | "last",
  floor: number,
): number | null {
  if (edge === "first") {
    for (let at = floor; at + duration <= DAY_MINUTES; at += QUARTER) {
      if (fits(tasks, at, duration, id)) return at
    }
    return null
  }
  const last = Math.floor((DAY_MINUTES - duration) / QUARTER) * QUARTER
  for (let at = last; at >= floor; at -= QUARTER) if (fits(tasks, at, duration, id)) return at
  return null
}

/** The free start nearest to `desired`, never before `floor`. */
export function nearestFrom(
  tasks: readonly Task[],
  id: string,
  duration: number,
  desired: number,
  floor: number,
): number | null {
  const origin = Math.max(floor, Math.round(desired / QUARTER) * QUARTER)
  for (let distance = 0; distance <= DAY_MINUTES; distance += QUARTER) {
    for (const at of distance === 0 ? [origin] : [origin + distance, origin - distance]) {
      if (at < floor) continue
      if (fits(tasks, at, duration, id)) return at
    }
  }
  return null
}

export function upper(text: string): string {
  return text.toLocaleUpperCase("en-US")
}
