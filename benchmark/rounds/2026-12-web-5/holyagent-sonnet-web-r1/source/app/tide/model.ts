// The planner's vocabulary: what a task is, how the day is measured and which slots are free.
// Times of day are minutes since midnight; focus and the clock are counted in seconds.

export type CategoryId = "deep" | "admin" | "health" | "home" | "learning"

export interface Category {
  readonly id: CategoryId
  readonly name: string
}

export const CATEGORIES: ReadonlyArray<Category> = [
  { id: "deep", name: "Deep work" },
  { id: "admin", name: "Admin" },
  { id: "health", name: "Health" },
  { id: "home", name: "Home" },
  { id: "learning", name: "Learning" },
]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

/** What a person fills in for a task. */
export interface TaskDraft {
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, a multiple of {@link SLOT}. */
  readonly minutes: number
  /** Where the task starts on the timeline, or null while it waits. */
  readonly start: number | null
}

export interface Task extends TaskDraft {
  readonly id: number
  readonly done: boolean
  /** Seconds of focus spent on it. */
  readonly focused: number
}

export interface ScheduledTask extends Task {
  readonly start: number
}

/** A stretch of the day in which the timer ran, in seconds since midnight. */
export interface Session {
  readonly taskId: number
  readonly start: number
  readonly end: number
}

/** One task of a past day, as the weekly review keeps it. Lengths are in minutes. */
export interface WeekEntry {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

export interface WeekDay {
  readonly name: string
  readonly entries: ReadonlyArray<WeekEntry>
}

/** The timeline's step, in minutes. */
export const SLOT = 15
export const DAY_START = 6 * 60
export const DAY_END = 23 * 60
export const DAY_LENGTH = DAY_END - DAY_START
export const MAX_MINUTES = 240

/** The full hours of the timeline, the closing one included. */
export const HOURS = Array.from(
  { length: DAY_LENGTH / 60 + 1 },
  (_, index) => DAY_START / 60 + index,
)

const pad = (value: number) => String(value).padStart(2, "0")

/** A time of day, `09:15`. */
export const clockText = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(Math.floor(minutes % 60))}`

/** The span a task takes, `09:15 to 10:00`. */
export const spanText = (start: number, minutes: number) =>
  `${clockText(start)} to ${clockText(start + minutes)}`

/** A length for reading, `1 h 15 min`. */
export const lengthText = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A length for a table, `1:15`. */
export const compactLength = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${pad(whole % 60)}`
}

/** A countdown, `65:12`. */
export const timerText = (seconds: number) =>
  `${pad(Math.floor(seconds / 60))}:${pad(Math.floor(seconds % 60))}`

export const isScheduled = (task: Task): task is ScheduledTask => task.start !== null

/** The tasks on the timeline, in order of time. */
export const scheduledTasks = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

/** The waiting tasks: open ones first, in the order they were added. */
export const waitingTasks = (tasks: ReadonlyArray<Task>) =>
  tasks.filter((task) => !isScheduled(task)).toSorted((a, b) => Number(a.done) - Number(b.done))

export const remainingSeconds = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

/** The share of a task's plan that was focused, from 0 to 1. */
export const progressOf = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

export const clampStart = (start: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, start))

export const snap = (minutes: number) => Math.round(minutes / SLOT) * SLOT

/** The task that already holds part of the span, or undefined when the span is free. */
export const conflictAt = (
  tasks: ReadonlyArray<Task>,
  id: number | null,
  start: number,
  minutes: number,
) =>
  tasks
    .filter(isScheduled)
    .find(
      (task) => task.id !== id && start < task.start + task.minutes && task.start < start + minutes,
    )

/** Every start of the day at which a task of this length fits. */
export const freeStarts = (tasks: ReadonlyArray<Task>, id: number | null, minutes: number) => {
  const starts: Array<number> = []
  for (let start = DAY_START; start <= DAY_END - minutes; start += SLOT)
    if (conflictAt(tasks, id, start, minutes) === undefined) starts.push(start)
  return starts
}

/** The free start closest to the wanted one, or null when the day has no room. */
export const nearestStart = (
  tasks: ReadonlyArray<Task>,
  id: number | null,
  minutes: number,
  wanted: number,
) => {
  let best: number | null = null
  for (const start of freeStarts(tasks, id, minutes))
    if (best === null || Math.abs(start - wanted) < Math.abs(best - wanted)) best = start
  return best
}

/** The first free start at or after a time of day, or null when nothing is left. */
export const nextStart = (
  tasks: ReadonlyArray<Task>,
  id: number | null,
  minutes: number,
  from: number,
) => freeStarts(tasks, id, minutes).find((start) => start > from - SLOT) ?? null

export interface DayTotals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
  /** The share of the plan that was focused, from 0 to 1. */
  readonly share: number
}

/** The day's three totals. Planned counts what is on the timeline. */
export const dayTotals = (tasks: ReadonlyArray<Task>): DayTotals => {
  const scheduled = tasks.filter(isScheduled)
  const planned = scheduled.reduce((sum, task) => sum + task.minutes, 0)
  const focused = tasks.reduce((sum, task) => sum + task.focused, 0) / 60
  return {
    planned,
    focused,
    done: scheduled.filter((task) => task.done).length,
    count: scheduled.length,
    share: planned === 0 ? 0 : Math.min(1, focused / planned),
  }
}

export interface ReviewDay extends DayTotals {
  readonly name: string
  readonly entries: ReadonlyArray<WeekEntry>
}

export const reviewDay = (day: WeekDay): ReviewDay => {
  const planned = day.entries.reduce((sum, entry) => sum + entry.planned, 0)
  const focused = day.entries.reduce((sum, entry) => sum + entry.focused, 0)
  return {
    name: day.name,
    entries: day.entries,
    planned,
    focused,
    done: day.entries.filter((entry) => entry.done).length,
    count: day.entries.length,
    share: planned === 0 ? 0 : focused / planned,
  }
}

export interface Review {
  readonly days: ReadonlyArray<ReviewDay>
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
  readonly share: number
  readonly best: ReviewDay
  readonly categories: ReadonlyArray<
    Category & { readonly focused: number; readonly share: number }
  >
}

/** Sums the week up: each day, the totals, the day with the most focus and the categories. */
export const reviewWeek = (week: ReadonlyArray<WeekDay>): Review => {
  const days = week.map(reviewDay)
  const sum = (pick: (day: ReviewDay) => number) =>
    days.reduce((total, day) => total + pick(day), 0)
  const planned = sum((day) => day.planned)
  const focused = sum((day) => day.focused)
  const entries = days.flatMap((day) => day.entries)
  return {
    days,
    planned,
    focused,
    done: sum((day) => day.done),
    count: sum((day) => day.count),
    share: focused / planned,
    best: days.reduce((best, day) => (day.focused > best.focused ? day : best)),
    categories: CATEGORIES.map((category) => {
      const spent = entries
        .filter((entry) => entry.category === category.id)
        .reduce((total, entry) => total + entry.focused, 0)
      return { ...category, focused: spent, share: spent / focused }
    }).toSorted((a, b) => b.focused - a.focused),
  }
}

export const percent = (share: number) => `${Math.round(share * 100)}%`
