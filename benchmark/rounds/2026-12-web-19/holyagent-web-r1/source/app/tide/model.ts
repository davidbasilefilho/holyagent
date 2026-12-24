/** The kinds of task, in the order every list of them uses. */
export const CATEGORIES = ["deep", "admin", "health", "home", "learning"] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  deep: "Deep work",
  admin: "Admin",
  health: "Health",
  home: "Home",
  learning: "Learning",
}

/** One task. `start` is in minutes after midnight, or null while the task waits to be scheduled. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  readonly minutes: number
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus already banked on the task, without the stretch that is running now. */
  readonly focused: number
}

/** A task that has its place on the day. */
export type Scheduled = Task & { readonly start: number }

/** The day runs from 06:00 to midnight, in steps of a quarter of an hour. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const STEP = 15
export const MAX_MINUTES = 240

/** The hours the day covers, 6 to 23. */
export const HOURS: ReadonlyArray<number> = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START / 60 + index,
)

export const isScheduled = (task: Task): task is Scheduled => task.start !== null

export const byStart = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

export const waitingOf = (tasks: ReadonlyArray<Task>) => tasks.filter((task) => !isScheduled(task))

export const endOf = (task: Scheduled) => task.start + task.minutes

const two = (value: number) => String(value).padStart(2, "0")

/** A time of day such as 09:30. */
export const clock = (minutes: number) =>
  `${two(Math.floor(minutes / 60) % 24)}:${two(Math.floor(minutes) % 60)}`

/** A span such as 09:30–11:00. */
export const span = (start: number, minutes: number) =>
  `${clock(start)}\u2013${clock(start + minutes)}`

/** A span as a screen reader should say it. */
export const spokenSpan = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length of time such as 1 h 30 min. */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as a timer shows them, such as 42:07. */
export const stopwatch = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds))
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}

export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP

export const clampStart = (start: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, start))

/** The scheduled task that a span would overlap, leaving out the task being moved. */
export const clashAt = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) =>
  byStart(tasks).find(
    (other) => other.id !== id && other.start < start + minutes && endOf(other) > start,
  )

/** The first free start at or after `from`, or, when the rest of the day is full, the first of all. */
export const firstFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  minutes: number,
  from: number,
) => {
  const search = (first: number) => {
    for (let start = first; start + minutes <= DAY_END; start += STEP)
      if (clashAt(tasks, id, start, minutes) === undefined) return start
    return undefined
  }
  return search(Math.max(DAY_START, Math.ceil(from / STEP) * STEP)) ?? search(DAY_START)
}

/** Where a task lands when it is let go at `wanted`: there, or one step beside it when that is free. */
export const landing = (
  tasks: ReadonlyArray<Task>,
  id: string,
  minutes: number,
  wanted: number,
) => {
  const start = clampStart(snap(wanted), minutes)
  const clash = clashAt(tasks, id, start, minutes)
  if (clash === undefined) return { start, clash }
  const near = [start - STEP, start + STEP].find(
    (other) =>
      clampStart(other, minutes) === other && clashAt(tasks, id, other, minutes) === undefined,
  )
  return near === undefined ? { start, clash } : { start: near, clash: undefined }
}

/** The task whose time it is, else the next one still to do, else any task still to do. */
export const currentTask = (tasks: ReadonlyArray<Task>, minute: number) => {
  const open = byStart(tasks).filter((task) => !task.done)
  return (
    open.find((task) => task.start <= minute && endOf(task) > minute) ??
    open.find((task) => task.start > minute) ??
    open.at(-1) ??
    tasks.find((task) => !task.done)
  )
}

/** The totals of a day: what is on the timeline, and the focus put into it. */
export const totalsOf = (tasks: ReadonlyArray<Task>, focusedSeconds: (task: Task) => number) => {
  const day = byStart(tasks)
  return {
    planned: day.reduce((sum, task) => sum + task.minutes, 0),
    focused: Math.floor(day.reduce((sum, task) => sum + focusedSeconds(task), 0) / 60),
    done: day.filter((task) => task.done).length,
    count: day.length,
  }
}
