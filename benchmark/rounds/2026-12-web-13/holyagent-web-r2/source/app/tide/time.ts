import { DAY_END, DAY_START, STEP, type Task } from "./data"

const pad = (value: number) => String(value).padStart(2, "0")

/** A time of day such as `09:15`, from minutes since midnight. */
export const clockTime = (minutes: number) => {
  const whole = Math.floor(minutes + 1e-6)
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** A span of the day such as `09:15 to 10:00`. */
export const span = (start: number, minutes: number) =>
  `${clockTime(start)} to ${clockTime(start + minutes)}`

/** A length of time in words short enough for a label: `45 min`, `1 h`, `1 h 30 min`. */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A countdown such as `33:00`: whole minutes and seconds, minutes running past 60. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds - 1e-6))
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** The seconds of its plan a task still has. */
export const remaining = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

/** How much of its plan a task has been focused, from 0 to 1. */
export const progress = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP

const clampStart = (start: number, minutes: number) =>
  Math.min(Math.max(start, DAY_START), DAY_END - minutes)

/** The scheduled task that a task of this length would overlap at `start`, if any. */
export const clashAt = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  ignoreId?: string,
) =>
  tasks.find(
    (other) =>
      other.id !== ignoreId &&
      other.start !== null &&
      other.start < start + minutes &&
      start < other.start + other.minutes,
  )

/** Every start of the day where a task of this length fits. */
export const freeStarts = (tasks: ReadonlyArray<Task>, minutes: number, ignoreId?: string) => {
  const starts: Array<number> = []
  for (let start = DAY_START; start + minutes <= DAY_END; start += STEP)
    if (clashAt(tasks, start, minutes, ignoreId) === undefined) starts.push(start)
  return starts
}

/** The free start nearest to `wanted`, or null when the day has no room. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  wanted: number,
  minutes: number,
  ignoreId?: string,
) =>
  freeStarts(tasks, minutes, ignoreId).reduce<number | null>(
    (best, start) =>
      best === null || Math.abs(start - wanted) < Math.abs(best - wanted) ? start : best,
    null,
  )

/** The first free start from `from` on, else the last one before it, else null. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  from: number,
  minutes: number,
  ignoreId?: string,
) => {
  const starts = freeStarts(tasks, minutes, ignoreId)
  return starts.find((start) => start >= from) ?? starts.at(-1) ?? null
}

/** Any start as one the day can hold, in steps of a quarter of an hour. */
export const validStart = (start: number, minutes: number) => clampStart(snap(start), minutes)
