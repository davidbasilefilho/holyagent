/** The categories a task can have. Each vision draws them in its own way. */
export const CATEGORIES = ["studio", "admin", "people", "body", "home"] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  studio: "Studio",
  admin: "Admin",
  people: "People",
  body: "Body",
  home: "Home",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** The planned length, in minutes. */
  readonly minutes: number
  /** The minute of the day it starts at, or null while it waits to be scheduled. */
  readonly start: number | null
  /** The focused time so far, in seconds. */
  readonly focused: number
  readonly done: boolean
}

/** What a person fills in to add or edit a task. */
export type Draft = Pick<Task, "title" | "category" | "minutes" | "start">

/** A task that has a place on the timeline. */
export type ScheduledTask = Task & { readonly start: number }

/** A stretch of the day spent in focus, in seconds of the day. */
export interface Session {
  readonly taskId: string
  readonly start: number
  readonly end: number
}

/** The timeline runs from six in the morning to eleven at night, in quarter hours. */
export const DAY_START = 6 * 60
export const DAY_END = 23 * 60
export const DAY_MINUTES = DAY_END - DAY_START
export const STEP = 15
export const MAX_MINUTES = 240

/** The whole hours the timeline marks, its end included. */
export const HOURS: ReadonlyArray<number> = Array.from(
  { length: DAY_MINUTES / 60 + 1 },
  (_, index) => DAY_START / 60 + index,
)

const pad = (value: number) => String(value).padStart(2, "0")

export const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high)

/** A minute of the day as a clock time, such as 09:15. */
export const clock = (minute: number) =>
  `${pad(Math.floor(minute / 60))}:${pad(Math.floor(minute % 60))}`

/** A length in minutes in words, such as 1 h 30 min. */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as a timer readout, such as 81:05. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** When a task runs, such as 10:15 to 11:45. */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** Where a minute of the day falls on the timeline, from 0 to 1. */
export const fraction = (minute: number) => clamp((minute - DAY_START) / DAY_MINUTES, 0, 1)

/** How much of a task has been focused, from 0 to 1. */
export const progress = (task: Task) => clamp(task.focused / (task.minutes * 60), 0, 1)

/** The seconds of a task that are left to focus. */
export const remaining = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

export const isScheduled = (task: Task): task is ScheduledTask => task.start !== null

/** The scheduled tasks in the order of the day. */
export const agenda = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

/** The task that already holds part of a slot, if there is one. */
export const conflict = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  exceptId?: string,
) =>
  tasks.find(
    (task): task is ScheduledTask =>
      isScheduled(task) &&
      task.id !== exceptId &&
      start < task.start + task.minutes &&
      task.start < start + minutes,
  )

const fits = (tasks: ReadonlyArray<Task>, start: number, minutes: number, exceptId?: string) =>
  start >= DAY_START &&
  start + minutes <= DAY_END &&
  conflict(tasks, start, minutes, exceptId) === undefined

/** The first free start for a task at or after a minute, else the first one of the day. */
export const firstFit = (
  tasks: ReadonlyArray<Task>,
  minutes: number,
  from: number,
  exceptId?: string,
) => {
  const begin = Math.max(DAY_START, Math.floor(from / STEP) * STEP)
  for (let start = begin; start + minutes <= DAY_END; start += STEP)
    if (fits(tasks, start, minutes, exceptId)) return start
  for (let start = DAY_START; start < begin; start += STEP)
    if (fits(tasks, start, minutes, exceptId)) return start
  return null
}

/** The free start nearest to the one asked for, no further than `reach` minutes away. */
export const nearestFit = (
  tasks: ReadonlyArray<Task>,
  minutes: number,
  wanted: number,
  reach: number,
  exceptId?: string,
) => {
  for (let away = 0; away <= reach; away += STEP) {
    if (fits(tasks, wanted + away, minutes, exceptId)) return wanted + away
    if (fits(tasks, wanted - away, minutes, exceptId)) return wanted - away
  }
  return null
}

/** Why a task cannot go somewhere, in words. */
export const taken = (other: ScheduledTask) =>
  `${other.title} is there from ${span(other.start, other.minutes)}.`
