import { DAY_END, DAY_START, PREVIOUS_WEEK, SNAP_MIN } from "./data"
import type { FocusState, ReviewDay, TagId, Task, WeekSummary } from "./types"

/** Pure helpers for time: formatting, snapping, lanes and the week summary. */

const pad = (n: number) => String(n).padStart(2, "0")

/** "9:15 AM" (12-hour, the default) or "09:15" (24-hour). */
export function formatClock(minute: number, style: "12h" | "24h" = "12h"): string {
  const total = Math.round(minute) % (24 * 60)
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  if (style === "24h") return `${pad(hours)}:${pad(minutes)}`
  const suffix = hours < 12 ? "AM" : "PM"
  const twelve = hours % 12 === 0 ? 12 : hours % 12
  return `${twelve}:${pad(minutes)} ${suffix}`
}

/** "9 AM", "12 PM": an hour label for a scale. */
export function formatHour(hour: number, style: "12h" | "24h" = "12h"): string {
  const h = ((hour % 24) + 24) % 24
  if (style === "24h") return pad(h)
  const suffix = h < 12 ? "AM" : "PM"
  return `${h % 12 === 0 ? 12 : h % 12} ${suffix}`
}

/** "9:15 – 10:00 AM" for a span, sharing the suffix when it can. */
export function formatSpan(start: number, end: number): string {
  const a = formatClock(start)
  const b = formatClock(end)
  if (a.slice(-2) === b.slice(-2)) return `${a.slice(0, -3)} – ${b}`
  return `${a} – ${b}`
}

/** "1 h 30 min", "45 min", "2 h". */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  const hours = Math.floor(m / 60)
  const rest = m % 60
  if (hours === 0) return `${rest} min`
  if (rest === 0) return `${hours} h`
  return `${hours} h ${rest} min`
}

/** "1h30", "45m": a compact duration for tight spaces. */
export function formatDurationShort(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  const hours = Math.floor(m / 60)
  const rest = m % 60
  if (hours === 0) return `${rest}m`
  if (rest === 0) return `${hours}h`
  return `${hours}h${pad(rest)}`
}

/** "24:59" or "1:02:03" for a countdown or a stopwatch. Negative values get a leading minus. */
export function formatTimer(ms: number): string {
  const negative = ms < 0
  const total = Math.floor(Math.abs(ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const body = hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
  return negative ? `−${body}` : body
}

/** Spoken form of a timer for screen readers: "24 minutes 59 seconds". */
export function speakTimer(ms: number): string {
  const total = Math.max(0, Math.floor(Math.abs(ms) / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const parts: string[] = []
  if (hours) parts.push(`${hours} hour${hours === 1 ? "" : "s"}`)
  if (minutes) parts.push(`${minutes} minute${minutes === 1 ? "" : "s"}`)
  if (!hours && (seconds || !minutes)) parts.push(`${seconds} second${seconds === 1 ? "" : "s"}`)
  return parts.join(" ")
}

/** Minutes after midnight, with fractions, of an epoch time. */
export function minuteOfDay(epochMs: number): number {
  const d = new Date(epochMs)
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60 + d.getMilliseconds() / 60_000
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Snap to the drag grid and keep the whole task inside the visible day. */
export function snapStart(minute: number, durationMin: number, step = SNAP_MIN): number {
  const snapped = Math.round(minute / step) * step
  return clamp(snapped, DAY_START, Math.max(DAY_START, DAY_END - durationMin))
}

/** Where `minute` falls along the visible day, from 0 to 1. */
export function dayFraction(minute: number): number {
  return (minute - DAY_START) / (DAY_END - DAY_START)
}

export function endOf(task: Task): number {
  return (task.startMin ?? 0) + task.durationMin
}

/** Scheduled tasks by start time. */
export function scheduledTasks(tasks: readonly Task[]): Task[] {
  return tasks
    .filter((task) => task.startMin !== null)
    .toSorted((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0) || a.id.localeCompare(b.id))
}

export function unscheduledTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter((task) => task.startMin === null)
}

/**
 * The first start at or after `from` where a task of `durationMin` fits
 * without overlapping another scheduled task (other than `ignoreId`).
 */
export function findFreeSlot(
  tasks: readonly Task[],
  durationMin: number,
  from: number,
  ignoreId?: string,
): number {
  const busy = scheduledTasks(tasks).filter((task) => task.id !== ignoreId)
  let start = snapStart(Math.ceil(from / SNAP_MIN) * SNAP_MIN, durationMin)
  for (let guard = 0; guard < 200; guard++) {
    const end = start + durationMin
    const clash = busy.find((task) => (task.startMin ?? 0) < end && endOf(task) > start)
    if (!clash) return start
    start = snapStart(Math.ceil(endOf(clash) / SNAP_MIN) * SNAP_MIN, durationMin)
    if (start + durationMin >= DAY_END) break
  }
  return snapStart(from, durationMin)
}

export interface LaneLayout {
  readonly task: Task
  /** Index of the column the task sits in within its cluster of overlaps. */
  readonly lane: number
  /** Number of columns in the cluster. */
  readonly lanes: number
}

/** Side-by-side columns for overlapping tasks, like a calendar does. */
export function layoutLanes(tasks: readonly Task[]): LaneLayout[] {
  const sorted = scheduledTasks(tasks)
  const result: LaneLayout[] = []
  let cluster: { task: Task; lane: number }[] = []
  let clusterEnd = -1
  let laneEnds: number[] = []

  const flush = () => {
    const lanes = Math.max(1, laneEnds.length)
    for (const item of cluster) result.push({ task: item.task, lane: item.lane, lanes })
    cluster = []
    laneEnds = []
  }

  for (const task of sorted) {
    const start = task.startMin ?? 0
    if (start >= clusterEnd) flush()
    let lane = laneEnds.findIndex((end) => end <= start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(endOf(task))
    } else {
      laneEnds[lane] = endOf(task)
    }
    cluster.push({ task, lane })
    clusterEnd = Math.max(clusterEnd, endOf(task))
  }
  flush()
  return result
}

/** Focus time of the current session, in ms, at `now`. */
export function sessionElapsedMs(focus: FocusState | null, now: number | null): number {
  if (!focus) return 0
  const running =
    focus.status === "running" && focus.segmentStartedAt !== null && now !== null
      ? Math.max(0, now - focus.segmentStartedAt)
      : 0
  return focus.accumulatedMs + running
}

/** All focus time on a task so far, in ms, counting the session that is running. */
export function taskFocusedMs(task: Task, focus: FocusState | null, now: number | null): number {
  return task.focusedMs + (focus?.taskId === task.id ? sessionElapsedMs(focus, now) : 0)
}

/** Planned time left on a task, in ms; negative once it runs over. */
export function taskRemainingMs(task: Task, focus: FocusState | null, now: number | null): number {
  return task.durationMin * 60_000 - taskFocusedMs(task, focus, now)
}

/** Share of the planned time already focused, from 0 to 1. */
export function taskProgress(task: Task, focus: FocusState | null, now: number | null): number {
  return clamp(taskFocusedMs(task, focus, now) / (task.durationMin * 60_000), 0, 1)
}

/** Totals, best day, tag mix and hour profile of the review week. */
export function summarizeWeek(days: readonly ReviewDay[]): WeekSummary {
  const plannedMin = days.reduce((s, d) => s + d.plannedMin, 0)
  const focusedMin = days.reduce((s, d) => s + d.focusedMin, 0)
  const tasksPlanned = days.reduce((s, d) => s + d.tasksPlanned, 0)
  const tasksDone = days.reduce((s, d) => s + d.tasksDone, 0)
  const blocks = days.flatMap((d) => d.blocks)
  const tagTotals = new Map<TagId, number>()
  const byHour = Array.from({ length: 24 }, () => 0)
  for (const block of blocks) {
    tagTotals.set(block.tag, (tagTotals.get(block.tag) ?? 0) + block.endMin - block.startMin)
    for (let m = block.startMin; m < block.endMin; m++) {
      const hour = Math.floor(m / 60)
      byHour[hour] = (byHour[hour] ?? 0) + 1
    }
  }
  const first = days[0]
  if (!first) throw new Error("The review week has no days.")
  const bestDay = days.reduce((best, d) => (d.focusedMin > best.focusedMin ? d : best), first)
  const quietestDay = days.reduce((q, d) => (d.focusedMin < q.focusedMin ? d : q), first)
  const change = (now: number, before: number) => (before === 0 ? 0 : (now - before) / before)
  return {
    plannedMin,
    focusedMin,
    tasksPlanned,
    tasksDone,
    sessions: blocks.length,
    longestBlockMin: blocks.reduce((m, x) => Math.max(m, x.endMin - x.startMin), 0),
    focusRatio: plannedMin === 0 ? 0 : focusedMin / plannedMin,
    completion: tasksPlanned === 0 ? 0 : tasksDone / tasksPlanned,
    bestDay,
    quietestDay,
    byTag: [...tagTotals.entries()]
      .map(([tag, minutes]) => ({ tag, minutes }))
      .toSorted((a, b) => b.minutes - a.minutes),
    byHour,
    delta: {
      plannedMin: change(plannedMin, PREVIOUS_WEEK.plannedMin),
      focusedMin: change(focusedMin, PREVIOUS_WEEK.focusedMin),
      tasksDone: change(tasksDone, PREVIOUS_WEEK.tasksDone),
    },
  }
}

/** "+12%" / "−8%" for a change. */
export function formatDelta(fraction: number): string {
  const pct = Math.round(fraction * 100)
  if (pct === 0) return "±0%"
  return pct > 0 ? `+${pct}%` : `−${Math.abs(pct)}%`
}
