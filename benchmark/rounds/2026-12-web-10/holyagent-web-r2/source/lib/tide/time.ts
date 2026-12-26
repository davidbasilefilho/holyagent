import { CATEGORIES, DAY_END, DAY_START, type DayRecord, type Task } from "./data"

/** The planner's grid, in minutes: every start and length is a multiple of it. */
export const SLOT = 15

const pad = (value: number) => String(value).padStart(2, "0")

/** Minutes of the day as a 24-hour clock time, `09:45`. */
export const clockTime = (minutes: number) =>
  `${pad(Math.floor(minutes / 60) % 24)}:${pad(Math.floor(minutes % 60))}`

export const spanOf = (start: number, minutes: number) =>
  `${clockTime(start)}–${clockTime(start + minutes)}`

/** Seconds as a countdown, `72:05`. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** Minutes as a label, `1 h 30 min`. */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Minutes as a table figure, `5:05`. */
export const hoursFigure = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${pad(whole % 60)}`
}

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value))

/** The nearest slot a task of this length can start at and still end within the day. */
export const snapStart = (minutes: number, length: number) =>
  clamp(Math.round(minutes / SLOT) * SLOT, DAY_START, DAY_END - length)

export type ScheduledTask = Task & { readonly start: number }

export const isScheduled = (task: Task): task is ScheduledTask => task.start !== null

export const byStart = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

/** The task a span would overlap, if any; `exceptId` is the task being placed. */
export const conflictAt = (
  tasks: ReadonlyArray<Task>,
  exceptId: string | null,
  start: number,
  minutes: number,
) =>
  byStart(tasks).find(
    (task) =>
      task.id !== exceptId && start < task.start + task.minutes && task.start < start + minutes,
  ) ?? null

const slotsBetween = (low: number, high: number) =>
  Array.from(
    { length: Math.max(0, Math.floor((high - low) / SLOT) + 1) },
    (_, index) => low + index * SLOT,
  )

/** The first start at or after `from` where a task fits, else the first of the day, else null. */
export const firstFree = (
  tasks: ReadonlyArray<Task>,
  exceptId: string | null,
  minutes: number,
  from: number,
) => {
  const last = DAY_END - minutes
  const first = Math.max(DAY_START, Math.ceil(from / SLOT) * SLOT)
  return (
    [...slotsBetween(first, last), ...slotsBetween(DAY_START, Math.min(first, last))].find(
      (start) => conflictAt(tasks, exceptId, start, minutes) === null,
    ) ?? null
  )
}

/** Seconds of the plan a task has left. */
export const remainingOf = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

/** How much of a task's plan has been focused, from 0 to 1. */
export const shareOf = (task: Task) => clamp(task.focused / (task.minutes * 60), 0, 1)

export interface Totals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
  /** Focused over planned, from 0 to 1. */
  readonly share: number
}

/** The figures of a set of tasks, in minutes; only tasks on the timeline count. */
export const totalsOf = (tasks: ReadonlyArray<Task>): Totals => {
  const scheduled = byStart(tasks)
  const planned = scheduled.reduce((sum, task) => sum + task.minutes, 0)
  const focused = Math.floor(scheduled.reduce((sum, task) => sum + task.focused, 0) / 60)
  return {
    planned,
    focused,
    done: scheduled.filter((task) => task.done).length,
    count: scheduled.length,
    share: planned === 0 ? 0 : clamp(focused / planned, 0, 1),
  }
}

export const weekTotals = (days: ReadonlyArray<DayRecord>) =>
  totalsOf(days.flatMap((record) => record.tasks))

/** Focused minutes by category, largest first. */
export const focusByCategory = (days: ReadonlyArray<DayRecord>) =>
  CATEGORIES.map(({ id, name }) => ({
    id,
    name,
    minutes: weekTotals(
      days.map((record) => ({
        ...record,
        tasks: record.tasks.filter((task) => task.category === id),
      })),
    ).focused,
  })).toSorted((a, b) => b.minutes - a.minutes)

/** The day of the week with the most focus. */
export const bestDay = (days: ReadonlyArray<DayRecord>) =>
  days.reduce<DayRecord | null>(
    (best, record) =>
      best === null || totalsOf(record.tasks).focused > totalsOf(best.tasks).focused
        ? record
        : best,
    null,
  )
