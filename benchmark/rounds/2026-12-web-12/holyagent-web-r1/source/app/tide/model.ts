/** The kinds of task a day holds. */
export type CategoryId = "deep" | "meet" | "admin" | "health" | "home"

/** One task of today. Times are minutes from midnight; focused time is in seconds. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  /** When the task starts, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly focused: number
  readonly done: boolean
}

/** What a person fills in for a task. */
export type TaskDraft = Pick<Task, "title" | "category" | "minutes" | "start">

/** A stretch of the day spent focusing, in seconds from midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** One task of a past day. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  /** Minutes focused. */
  readonly focused: number
  readonly done: boolean
}

/** One day of the past week. */
export interface PastDay {
  readonly weekday: string
  readonly short: string
  readonly date: number
  readonly tasks: ReadonlyArray<PastTask>
}

/** The first and the last minute of the timeline, and the step every time snaps to. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const STEP = 15
export const MAX_MINUTES = 240

/** The hours of the timeline, 6 to 23. */
export const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, index) => index + 6)

const pad = (value: number) => String(value).padStart(2, "0")

/** A minute of the day as `9:30`. */
export const formatTime = (minute: number) =>
  `${Math.floor(minute / 60) % 24}:${pad(Math.floor(minute) % 60)}`

/** A minute of the day as `09:30`, for columns that line up. */
export const formatTimePadded = (minute: number) => formatTime(minute).padStart(5, "0")

/** The span of a scheduled task as `9:30 to 11:00`. */
export const formatSpan = (start: number, minutes: number) =>
  `${formatTime(start)} to ${formatTime(start + minutes)}`

/** A length as `1 h 30 min`. */
export const formatLength = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A countdown as `54:00`, or `1:24:00` from an hour up. */
export const formatClock = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds))
  const hours = Math.floor(whole / 3600)
  const tail = `${pad(Math.floor(whole / 60) % 60)}:${pad(whole % 60)}`
  return hours === 0 ? tail : `${hours}:${tail}`
}

/** The seconds of focus a task still needs. */
export const leftOf = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

/** How much of a task has been focused, 0 to 1. */
export const shareOf = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

export const isScheduled = (task: Task): task is Task & { readonly start: number } =>
  task.start !== null

/** The scheduled tasks in order of time. */
export const agendaOf = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

/** The unscheduled tasks, finished ones last. */
export const waitingOf = (tasks: ReadonlyArray<Task>) =>
  tasks.filter((task) => task.start === null).toSorted((a, b) => Number(a.done) - Number(b.done))

/** The scheduled task that a task would overlap at `start`, if any. */
export const overlapAt = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) =>
  agendaOf(tasks).find(
    (other) =>
      other.id !== id && other.start < start + minutes && start < other.start + other.minutes,
  )

/** Snaps a minute to the step and keeps the whole task inside the day. */
export const clampStart = (minute: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(minute / STEP) * STEP))

/** The first start from `from` on where a task of this length fits, then the first of the day. */
export const firstFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  from: number,
  minutes: number,
) => {
  const first = clampStart(Math.floor(from / STEP) * STEP, minutes)
  const starts = [
    ...Array.from({ length: (DAY_END - first) / STEP }, (_, index) => first + index * STEP),
    ...Array.from({ length: (first - DAY_START) / STEP }, (_, index) => DAY_START + index * STEP),
  ]
  return starts.find(
    (start) => start + minutes <= DAY_END && overlapAt(tasks, id, start, minutes) === undefined,
  )
}

/** The day's figures: minutes planned and focused on the timeline, and tasks finished. */
export const totalsOf = (tasks: ReadonlyArray<Task>) => {
  const counted = tasks.filter((task) => task.start !== null || task.done)
  return {
    planned: counted.reduce((sum, task) => sum + task.minutes, 0),
    focused: counted.reduce((sum, task) => sum + task.focused / 60, 0),
    done: counted.filter((task) => task.done).length,
    count: counted.length,
  }
}

/** The figures of a past day, or of several together. */
export const pastTotals = (tasks: ReadonlyArray<PastTask>) => {
  const planned = tasks.reduce((sum, task) => sum + task.minutes, 0)
  const focused = tasks.reduce((sum, task) => sum + task.focused, 0)
  return {
    planned,
    focused,
    done: tasks.filter((task) => task.done).length,
    count: tasks.length,
    share: planned === 0 ? 0 : focused / planned,
  }
}
