/** The kinds of task Tide knows. Every vision draws each one with its own mark and its name. */
export const CATEGORIES = [
  { id: "work", name: "Work" },
  { id: "meetings", name: "Meetings" },
  { id: "learning", name: "Learning" },
  { id: "health", name: "Health" },
  { id: "home", name: "Home" },
] as const

export type CategoryId = (typeof CATEGORIES)[number]["id"]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

/** The day runs from 06:00 to midnight. Times of day are minutes after midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
/** Tasks start on a quarter hour and last whole quarters. */
export const SLOT = 15
export const MAX_MINUTES = 240

/** The full hours of the day, 6 to 23. */
export const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, i) => DAY_START / 60 + i,
)

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes. */
  readonly minutes: number
  /** Minutes after midnight, or null while the task waits. */
  readonly start: number | null
  readonly done: boolean
}

export interface ScheduledTask extends Task {
  readonly start: number
}

/** A stretch of focus on the clock, in seconds after midnight. `to` is null while it runs. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number | null
}

/** One task of a past day, for the weekly review. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly name: string
  readonly short: string
  readonly date: number
  readonly tasks: ReadonlyArray<PastTask>
}

export const isScheduled = (task: Task): task is ScheduledTask => task.start !== null

export const scheduled = (tasks: ReadonlyArray<Task>): ReadonlyArray<ScheduledTask> =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

export const waiting = (tasks: ReadonlyArray<Task>): ReadonlyArray<Task> =>
  tasks.filter((task) => task.start === null)

const two = (value: number) => String(value).padStart(2, "0")

/** `585` as `09:45`. */
export const clock = (minutes: number) =>
  `${two(Math.floor(minutes / 60))}:${two(Math.floor(minutes % 60))}`

/** `585, 90` as `09:45 to 11:15`. */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** `90` as `1 h 30 min`. */
export const duration = (minutes: number) => {
  const whole = Math.floor(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** `90` as `1:30`, for tables and tight columns. */
export const hoursMinutes = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${two(Math.floor(minutes) % 60)}`

/** Seconds left as `64:00`, and past the plan as `+2:10`. */
export const countdown = (seconds: number) => {
  const whole = Math.ceil(seconds)
  const value = Math.abs(whole)
  return `${whole < 0 ? "+" : ""}${Math.floor(value / 60)}:${two(value % 60)}`
}

/** The same time in words, for screen readers. */
export const countdownWords = (seconds: number) =>
  seconds >= 0
    ? `${duration(Math.ceil(seconds / 60))} left`
    : `${duration(-seconds / 60)} over plan`

export const remaining = (task: Task, focused: number) => task.minutes * 60 - focused

/** How much of a task's plan has been focused, 0 to 1. */
export const share = (task: { readonly minutes: number }, focusedSeconds: number) =>
  Math.min(1, focusedSeconds / (task.minutes * 60))

/** The task a stretch of the day would overlap, if any. */
export const clashWith = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
): ScheduledTask | undefined =>
  scheduled(tasks).find(
    (task) => task.id !== id && task.start < start + minutes && start < task.start + task.minutes,
  )

export const fits = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) =>
  start >= DAY_START &&
  start + minutes <= DAY_END &&
  clashWith(tasks, id, start, minutes) === undefined

/** Every start the task fits at. */
export const freeStarts = (tasks: ReadonlyArray<Task>, id: string | null, minutes: number) => {
  const starts: Array<number> = []
  for (let start = DAY_START; start + minutes <= DAY_END; start += SLOT)
    if (fits(tasks, id, start, minutes)) starts.push(start)
  return starts
}

/** The quarter hour the clock is in. */
export const currentSlot = (now: number) => Math.floor(now / 60 / SLOT) * SLOT

/** Brings a raw time to the nearest quarter hour that keeps the task inside the day. */
export const snap = (raw: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(raw / SLOT) * SLOT))

/** The day's plan in figures: minutes planned and focused, and tasks done. */
export const totals = (tasks: ReadonlyArray<Task>, focus: Readonly<Record<string, number>>) => {
  const plan = scheduled(tasks)
  return {
    planned: plan.reduce((sum, task) => sum + task.minutes, 0),
    focused: Math.floor(plan.reduce((sum, task) => sum + (focus[task.id] ?? 0), 0) / 60),
    done: plan.filter((task) => task.done).length,
    count: plan.length,
  }
}

export const dayTotals = (day: PastDay) => ({
  planned: day.tasks.reduce((sum, task) => sum + task.minutes, 0),
  focused: day.tasks.reduce((sum, task) => sum + task.focused, 0),
  done: day.tasks.filter((task) => task.done).length,
  count: day.tasks.length,
})

export const weekTotals = (week: ReadonlyArray<PastDay>) =>
  week.map(dayTotals).reduce((sum, day) => ({
    planned: sum.planned + day.planned,
    focused: sum.focused + day.focused,
    done: sum.done + day.done,
    count: sum.count + day.count,
  }))

/** Minutes focused by category over the week, the largest first. */
export const weekByCategory = (week: ReadonlyArray<PastDay>) =>
  CATEGORIES.map((category) => ({
    ...category,
    focused: week
      .flatMap((day) => day.tasks)
      .filter((task) => task.category === category.id)
      .reduce((sum, task) => sum + task.focused, 0),
  })).toSorted((a, b) => b.focused - a.focused)

export const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100)

/** Where a time lies in the day, 0 to 1. */
export const dayShare = (minutes: number) => (minutes - DAY_START) / (DAY_END - DAY_START)

const asPercent = (value: number) => `${Number((value * 100).toFixed(4))}%`

/** A time, or a length, as a share of the day in CSS. */
export const atPercent = (minutes: number) => asPercent(dayShare(minutes))
export const lengthPercent = (minutes: number) => asPercent(minutes / (DAY_END - DAY_START))

/** The day with the most focused time. */
export const bestDay = (week: ReadonlyArray<PastDay>) =>
  week.reduce((best, day) => (dayTotals(day).focused > dayTotals(best).focused ? day : best))
