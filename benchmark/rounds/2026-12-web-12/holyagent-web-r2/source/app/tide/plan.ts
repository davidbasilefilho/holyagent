import { CATEGORIES, type CategoryId, DAY_END, DAY_START, STEP, type Task } from "./data"

const pad = (value: number) => String(value).padStart(2, "0")

/** A time of day, `09:15`, from minutes since midnight. */
export const clock = (minutes: number) =>
  `${pad(Math.floor(minutes / 60) % 24)}:${pad(Math.floor(minutes % 60))}`

/** The hours a task takes, `10:00–11:15`. */
export const span = (start: number, minutes: number) => `${clock(start)}–${clock(start + minutes)}`

/** A length in words short enough for a label: `45 min`, `1 h`, `1 h 15 min`. */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A countdown, `60:40`, from seconds: minutes are not broken into hours, so it stays one shape. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** Seconds a task has left of its planned length. */
export const remaining = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

/** The share of a task's planned length that was focused, from 0 to 1. */
export const progress = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

const clampStart = (start: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(start / STEP) * STEP))

/** The task that already holds part of `start`..`start + minutes`, if any. */
export const blockerOf = (
  tasks: ReadonlyArray<Task>,
  id: string | undefined,
  start: number,
  minutes: number,
) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      task.start < start + minutes &&
      start < task.start + task.minutes,
  )

/** Where a task would land: a start on the grid, and what is in the way when it does not fit. */
export interface Landing {
  readonly start: number
  readonly blocker?: Task | undefined
}

/**
 * Where a task put down near `wanted` lands. When the place is taken it moves to the nearest free
 * one within `reach` minutes, and otherwise stays put and names the task in the way.
 */
export const land = (
  tasks: ReadonlyArray<Task>,
  id: string,
  minutes: number,
  wanted: number,
  reach: number,
): Landing => {
  const start = clampStart(wanted, minutes)
  const blocker = blockerOf(tasks, id, start, minutes)
  if (blocker === undefined) return { start }
  for (let shift = STEP; shift <= reach; shift += STEP)
    for (const candidate of [start + shift, start - shift])
      if (
        clampStart(candidate, minutes) === candidate &&
        blockerOf(tasks, id, candidate, minutes) === undefined
      )
        return { start: candidate }
  return { start, blocker }
}

/** Every start at which `minutes` fit without touching another task. */
export const freeStarts = (
  tasks: ReadonlyArray<Task>,
  id: string | undefined,
  minutes: number,
): ReadonlyArray<number> => {
  const starts: Array<number> = []
  for (let start = DAY_START; start + minutes <= DAY_END; start += STEP)
    if (blockerOf(tasks, id, start, minutes) === undefined) starts.push(start)
  return starts
}

/** The first free start from `now` on, or the last one before it when the evening is full. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  id: string | undefined,
  minutes: number,
  now: number,
) => {
  const starts = freeStarts(tasks, id, minutes)
  return starts.find((start) => start >= now - STEP) ?? starts.at(-1)
}

export const byStart = (a: Task, b: Task) => (a.start ?? 0) - (b.start ?? 0)

export type Scheduled = Task & { readonly start: number }

export const isScheduled = (task: Task): task is Scheduled => task.start !== null

/** What a day came to: minutes planned and focused, and tasks done out of those planned. */
export interface Summary {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly total: number
  readonly categories: ReadonlyArray<{
    readonly id: CategoryId
    readonly name: string
    readonly focused: number
  }>
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

export const summarise = (tasks: ReadonlyArray<Task>): Summary => {
  const counted = tasks.filter((task) => task.start !== null || task.done)
  return {
    planned: sum(tasks.filter(isScheduled).map((task) => task.minutes)),
    focused: Math.round(sum(tasks.map((task) => task.focused)) / 60),
    done: counted.filter((task) => task.done).length,
    total: counted.length,
    categories: CATEGORIES.map(({ id, name }) => ({
      id,
      name,
      focused: Math.round(
        sum(tasks.filter((task) => task.category === id).map((task) => task.focused)) / 60,
      ),
    })),
  }
}

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", options)
  return (date: Date) => format.format(date)
}

export const weekday = formatter({ weekday: "long" })
export const weekdayShort = formatter({ weekday: "short" })
export const dayMonth = formatter({ day: "numeric", month: "long" })
export const dayMonthShort = formatter({ day: "numeric", month: "short" })
export const monthYear = formatter({ month: "long", year: "numeric" })
