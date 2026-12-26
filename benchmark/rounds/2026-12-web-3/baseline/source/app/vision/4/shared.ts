"use client"

import { useSyncExternalStore } from "react"

import {
  type TagId,
  type Task,
  type TideState,
  type TimerState,
  TAG_LABEL,
  focusedMs,
  formatClock,
} from "../../../lib/tide"

/** Height of one hour on the timeline, in px. */
export const HOUR_PX = 72
export const PX_PER_MIN = HOUR_PX / 60

export type View = "today" | "focus" | "week"

/** Lower-case kind names for sentences and accessible names. */
export function kindName(tag: TagId): string {
  return TAG_LABEL[tag].toLowerCase()
}

/** A media query as a value. `false` on the server and while hydrating. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(query)
      media.addEventListener("change", listener)
      return () => media.removeEventListener("change", listener)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** The accessible name of a block on the timeline. */
export function describeBlock(task: Task, timer: TimerState, now: number | null): string {
  const start = task.start ?? 0
  const focusedMin = Math.floor(focusedMs(task, timer, now) / 60_000)
  const parts = [
    `${formatClock(start)} to ${formatClock(start + task.duration)}`,
    task.title,
    kindName(task.tag),
    `${focusedMin} of ${task.duration} minutes focused`,
  ]
  if (timer.taskId === task.id) parts.push(timer.status === "paused" ? "focus paused" : "in focus now")
  if (task.done) parts.push("done")
  return parts.join(", ")
}

/** The task to offer next in the focus view: the next open block on the timeline, else the first unscheduled one. */
export function nextTask(state: TideState, nowMin: number | null): Task | undefined {
  const open = state.tasks.filter((task) => !task.done)
  const scheduled = open
    .filter((task): task is Task & { start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
  const upcoming =
    nowMin === null ? scheduled[0] : scheduled.find((task) => task.start + task.duration > nowMin)
  return upcoming ?? open.find((task) => task.start === null) ?? scheduled[0]
}

/** Durations as people say them: "1 h 30 min" without abbreviation. */
export function plainDuration(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  const h = `${hours} ${hours === 1 ? "hour" : "hours"}`
  const m = `${rest} ${rest === 1 ? "minute" : "minutes"}`
  if (hours === 0) return m
  if (rest === 0) return h
  return `${h} ${m}`
}

/** A smooth path through points that never overshoots (monotone cubic, Fritsch and Carlson). */
export function monotonePath(points: readonly (readonly [number, number])[]): string {
  const n = points.length
  if (n === 0) return ""
  const first = points[0]
  if (!first) return ""
  if (n === 1) return `M${first[0]},${first[1]}`
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1] ?? 0) - (xs[i] ?? 0)
    dx.push(h)
    slope.push(((ys[i + 1] ?? 0) - (ys[i] ?? 0)) / h)
  }
  const tangent: number[] = [slope[0] ?? 0]
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1] ?? 0
    const b = slope[i] ?? 0
    if (a * b <= 0) tangent.push(0)
    else {
      const wa = 2 * (dx[i] ?? 0) + (dx[i - 1] ?? 0)
      const wb = (dx[i] ?? 0) + 2 * (dx[i - 1] ?? 0)
      tangent.push((wa + wb) / (wa / a + wb / b))
    }
  }
  tangent.push(slope[n - 2] ?? 0)
  let d = `M${first[0]},${first[1]}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] ?? 0
    const x0 = xs[i] ?? 0
    const y0 = ys[i] ?? 0
    const x1 = xs[i + 1] ?? 0
    const y1 = ys[i + 1] ?? 0
    d += ` C${x0 + h / 3},${y0 + ((tangent[i] ?? 0) * h) / 3} ${x1 - h / 3},${y1 - ((tangent[i + 1] ?? 0) * h) / 3} ${x1},${y1}`
  }
  return d
}

/** One period of a gentle wave, repeated, as a closed shape whose flat part hangs `depth` px below. */
export function wavePath(width: number, period: number, amplitude: number, depth: number): string {
  let d = `M0,${amplitude}`
  for (let x = 0; x < width; x += period) {
    d += ` C${x + period * 0.25},0 ${x + period * 0.25},0 ${x + period * 0.5},${amplitude}`
    d += ` C${x + period * 0.75},${amplitude * 2} ${x + period * 0.75},${amplitude * 2} ${x + period},${amplitude}`
  }
  return `${d} L${width},${amplitude * 2 + depth} L0,${amplitude * 2 + depth} Z`
}
