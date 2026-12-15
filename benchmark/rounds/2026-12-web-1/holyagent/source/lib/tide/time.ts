import { DAY_END_MIN, DAY_START_MIN, MAX_ESTIMATE, MIN_ESTIMATE, SNAP_MIN } from "./data"
import type { Task, Timer } from "./types"

/** Time helpers. Minutes are minutes since local midnight unless a name says otherwise. */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function snap(minutes: number, step = SNAP_MIN): number {
  return Math.round(minutes / step) * step
}

/** A valid start for a block of `estimate` minutes: snapped and kept inside the day. */
export function clampStart(start: number, estimate: number): number {
  return clamp(snap(start), DAY_START_MIN, DAY_END_MIN - estimate)
}

export function clampEstimate(estimate: number): number {
  return clamp(snap(estimate), MIN_ESTIMATE, MAX_ESTIMATE)
}

/** Minutes since local midnight for an epoch timestamp, with fractions. */
export function minutesOfDay(epochMs: number): number {
  const date = new Date(epochMs)
  return (
    date.getHours() * 60 +
    date.getMinutes() +
    date.getSeconds() / 60 +
    date.getMilliseconds() / 60_000
  )
}

/** "9:30", or "09:30" with `pad`. 24-hour clock. */
export function formatClock(minutes: number, pad = false): string {
  const whole = Math.floor(minutes)
  const hours = Math.floor(whole / 60) % 24
  const mins = whole % 60
  return `${pad ? String(hours).padStart(2, "0") : hours}:${String(mins).padStart(2, "0")}`
}

/** "9:30 AM" style, for visions that prefer a 12-hour clock. */
export function formatClock12(minutes: number): string {
  const whole = Math.floor(minutes)
  const hours = Math.floor(whole / 60) % 24
  const mins = whole % 60
  const suffix = hours < 12 ? "AM" : "PM"
  const display = hours % 12 === 0 ? 12 : hours % 12
  return `${display}:${String(mins).padStart(2, "0")} ${suffix}`
}

/** "1h 30m", "45m", "2h". */
export function formatDuration(minutes: number): string {
  const total = Math.round(Math.abs(minutes))
  const hours = Math.floor(total / 60)
  const mins = total % 60
  if (hours === 0) return `${mins}m`
  if (mins === 0) return `${hours}h`
  return `${hours}h ${mins}m`
}

/** Spoken form for screen readers: "1 hour 30 minutes". */
export function speakDuration(minutes: number): string {
  const total = Math.round(Math.abs(minutes))
  const hours = Math.floor(total / 60)
  const mins = total % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`)
  if (mins > 0 || hours === 0) parts.push(`${mins} ${mins === 1 ? "minute" : "minutes"}`)
  return parts.join(" ")
}

/** "25:00" or "1:05:09" for a countdown or stopwatch. Negative values get a leading "+" (overtime). */
export function formatTimer(ms: number): string {
  const overtime = ms < 0
  const totalSeconds = Math.floor(Math.abs(ms) / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const mm = hours > 0 ? String(minutes).padStart(2, "0") : String(minutes)
  const body = `${hours > 0 ? `${hours}:` : ""}${mm}:${String(seconds).padStart(2, "0")}`
  return overtime ? `+${body}` : body
}

/** Time on the timer's current run, including the live segment. */
export function timerElapsedMs(timer: Timer | null, now: number | null): number {
  if (!timer) return 0
  const live =
    timer.segmentStart !== null && now !== null ? Math.max(0, now - timer.segmentStart) : 0
  return timer.elapsedMs + live
}

/** Focus time on a task so far, including a live timer run on it. */
export function taskFocusedMs(task: Task, timer: Timer | null, now: number | null): number {
  const running = timer && timer.taskId === task.id ? timerElapsedMs(timer, now) : 0
  return task.focusedMs + running
}

/** Planned time left on a task; negative once focus runs past the estimate. */
export function taskRemainingMs(task: Task, timer: Timer | null, now: number | null): number {
  return task.estimate * 60_000 - taskFocusedMs(task, timer, now)
}

/** Share of the estimate focused so far, from 0 to 1 (capped). */
export function taskProgress(task: Task, timer: Timer | null, now: number | null): number {
  return clamp(taskFocusedMs(task, timer, now) / (task.estimate * 60_000), 0, 1)
}

export function taskEnd(task: Task): number | null {
  return task.start === null ? null : task.start + task.estimate
}

export interface LaneSlot {
  readonly task: Task
  /** Column of the block within its group of overlapping blocks, from 0. */
  readonly lane: number
  /** Number of columns in that group. */
  readonly lanes: number
}

/** Places scheduled tasks side by side where they overlap, like a calendar. */
export function layoutLanes(tasks: readonly Task[]): readonly LaneSlot[] {
  const scheduled = tasks
    .filter((item): item is Task & { start: number } => item.start !== null)
    .toSorted((a, b) => a.start - b.start || b.estimate - a.estimate)
  const result: { task: Task; lane: number; lanes: number }[] = []
  let group: { task: Task; lane: number; lanes: number }[] = []
  let laneEnds: number[] = []
  let groupEnd = -1
  const closeGroup = () => {
    for (const slot of group) slot.lanes = laneEnds.length
    result.push(...group)
    group = []
    laneEnds = []
  }
  for (const item of scheduled) {
    if (item.start >= groupEnd) closeGroup()
    let lane = laneEnds.findIndex((end) => end <= item.start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(item.start + item.estimate)
    } else {
      laneEnds[lane] = item.start + item.estimate
    }
    groupEnd = Math.max(groupEnd, item.start + item.estimate)
    group.push({ task: item, lane, lanes: 1 })
  }
  closeGroup()
  return result
}
