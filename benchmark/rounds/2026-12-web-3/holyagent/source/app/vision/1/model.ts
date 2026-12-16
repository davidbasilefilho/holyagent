/** Types and pure helpers for the Grid planner (vision 1). */

import type { CSSProperties, KeyboardEvent, PointerEvent } from "react"

import {
  DAY_END,
  DAY_START,
  formatClock,
  overlapping,
  scheduledTasks,
  type Task,
} from "../../tide/data"
import type { TimerState } from "../../tide/use-tide"

export type View = "plan" | "focus" | "week"
export type DragSource = "inbox" | "timeline"

/** Minutes the timeline spans. */
export const DAY_MINUTES = DAY_END - DAY_START

/** The hours that carry a label on the timeline ruler, 6 AM to 11 PM. */
export const HOURS: readonly number[] = Array.from(
  { length: DAY_MINUTES / 60 + 1 },
  (_, index) => DAY_START / 60 + index,
)

/** Today in numbers, for the timeline header and the week view. */
export interface DaySummary {
  readonly plannedMinutes: number
  readonly focusedMinutes: number
  readonly tasksDone: number
  readonly tasksTotal: number
}

/** Where a dialog opens from, in viewport pixels. */
export interface Origin {
  readonly x: number
  readonly y: number
}

/** The actions a task row or block can trigger. */
export interface TaskActions {
  toggleDone: (task: Task) => void
  toggleFocus: (task: Task) => void
  edit: (task: Task, origin: Origin) => void
  remove: (task: Task, origin: Origin) => void
  unschedule: (task: Task) => void
  pointerDown: (event: PointerEvent<HTMLElement>, task: Task, source: DragSource) => void
  gripKeyDown: (event: KeyboardEvent<HTMLElement>, task: Task, source: DragSource) => void
  gripBlur: (task: Task) => void
}

/** The slot a dragged task would land in. */
export interface Preview {
  readonly start: number
  readonly minutes: number
  readonly title: string
  readonly conflicts: readonly string[]
  readonly keyboard: boolean
}

/** A style object that sets CSS custom properties. */
export function vars(values: Record<string, string | number>): CSSProperties {
  return values as CSSProperties
}

/** "9 AM" label for an hour on the ruler. */
export function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "AM" : "PM"
  const hours12 = hour % 12 === 0 ? 12 : hour % 12
  return `${hours12} ${suffix}`
}

/** "9:30–11:00 AM" for a block, repeating the AM or PM only when it changes. */
export function clockRange(start: number, minutes: number): string {
  const from = formatClock(start)
  const to = formatClock(start + minutes)
  const [fromTime, fromSuffix] = from.split(" ")
  const toSuffix = to.split(" ")[1]
  return fromSuffix === toSuffix ? `${fromTime}–${to}` : `${from}–${to}`
}

/** "9:30 AM to 11:00 AM" for screen readers. */
export function spokenRange(start: number, minutes: number): string {
  return `${formatClock(start)} to ${formatClock(start + minutes)}`
}

/** Titles of the scheduled tasks a task at `start` would overlap. */
export function conflictTitles(
  tasks: readonly Task[],
  start: number,
  minutes: number,
  ignoreId: string,
): string[] {
  return overlapping(tasks, start, minutes, ignoreId).map((task) => task.title)
}

/** "Overlaps Design review and Stand-up", or an empty string when the slot is free. */
export function conflictSentence(titles: readonly string[]): string {
  return titles.length === 0 ? "" : `Overlaps ${titles.join(" and ")}`
}

/** "24:59" for a time left. Minutes are never folded into hours, so the width stays steady. */
export function countdown(ms: number, round: "up" | "down" = "up"): string {
  const seconds = Math.max(0, round === "up" ? Math.ceil(ms / 1000) : Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`
}

/** Focus time on a task right now, the running stretch included. */
export function liveFocusedMs(task: Task, timer: TimerState, now: number): number {
  const running =
    timer.status === "running" && timer.taskId === task.id && timer.runningSince !== null
  return task.focusedMs + (running ? Math.max(0, now - (timer.runningSince ?? now)) : 0)
}

/** The task the focus panel offers when nothing is running: the earliest open task on the timeline. */
export function defaultTarget(tasks: readonly Task[]): Task | null {
  const open = tasks.filter((task) => !task.done)
  return scheduledTasks(open)[0] ?? open[0] ?? null
}

/** Side-by-side lanes for tasks that overlap in time. */
export function layoutLanes(tasks: readonly Task[]): Map<string, { lane: number; lanes: number }> {
  const result = new Map<string, { lane: number; lanes: number }>()
  let group: string[] = []
  let laneEnds: number[] = []
  let groupEnd = -1
  const close = () => {
    for (const id of group) {
      const entry = result.get(id)
      if (entry) entry.lanes = laneEnds.length
    }
    group = []
    laneEnds = []
  }
  for (const task of scheduledTasks(tasks)) {
    const start = task.start ?? 0
    if (start >= groupEnd) close()
    let lane = laneEnds.findIndex((end) => end <= start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(0)
    }
    laneEnds[lane] = start + task.minutes
    groupEnd = Math.max(groupEnd, start + task.minutes)
    group.push(task.id)
    result.set(task.id, { lane, lanes: 1 })
  }
  close()
  return result
}

/** "+1 h 5 min" or "−35 min" for a difference in minutes. */
export function signed(minutes: number, format: (minutes: number) => string): string {
  const rounded = Math.round(minutes)
  if (rounded === 0) return "On average"
  return `${rounded > 0 ? "+" : "−"}${format(Math.abs(rounded))}`
}
