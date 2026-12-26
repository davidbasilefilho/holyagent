import { DAY_END, DAY_START, SLOT, scheduledOf, type Task } from "./data"

const two = (value: number) => String(value).padStart(2, "0")

/** A minute of the day as `09:30`. */
export const clock = (minute: number) => `${two(Math.floor(minute / 60))}:${two(minute % 60)}`

/** A stretch of the day as `09:30 to 11:00`. */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length in words: `45 min`, `1 h`, `1 h 30 min`. */
export const length = (minutes: number) => {
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as `56:00`, or `1:12:05` from an hour up. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  return hours === 0
    ? `${two(minutes)}:${two(whole % 60)}`
    : `${hours}:${two(minutes)}:${two(whole % 60)}`
}

/** Seconds of its plan a task has left; negative once it runs over. */
export const remaining = (task: Task) => task.minutes * 60 - task.focused

/** The readout of a task's timer: the time left, or how far over its plan it is. */
export const readout = (task: Task) => {
  const left = remaining(task)
  return left >= 0
    ? { value: countdown(left), over: false }
    : { value: `+${countdown(Math.floor(-left))}`, over: true }
}

/** How much of its plan a task has been focused, 0 to 1. */
export const progress = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

export const snap = (minute: number) => Math.round(minute / SLOT) * SLOT

/** Keeps a start inside the day for a task of this length. */
export const clampStart = (start: number, minutes: number) =>
  Math.max(DAY_START, Math.min(DAY_END - minutes, start))

/** The task already in the way of a stretch of the day, if any. */
export const clashAt = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  ignoreId?: string,
) =>
  scheduledOf(tasks).find(
    (entry) =>
      entry.id !== ignoreId && start < entry.start + entry.minutes && entry.start < start + minutes,
  ) ?? null

const STARTS: ReadonlyArray<number> = Array.from(
  { length: (DAY_END - DAY_START) / SLOT },
  (_, index) => DAY_START + index * SLOT,
)

/** Every start at which a task of this length fits between the others. */
export const freeStarts = (tasks: ReadonlyArray<Task>, minutes: number, ignoreId?: string) =>
  STARTS.filter(
    (start) => start + minutes <= DAY_END && clashAt(tasks, start, minutes, ignoreId) === null,
  )

/** The free start closest to the one wanted, or null when the task fits nowhere. */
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

/** The first free start from a time of the day on, else the nearest one before it. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  from: number,
  minutes: number,
  ignoreId?: string,
) => {
  const earliest = Math.floor(from / SLOT) * SLOT
  return (
    freeStarts(tasks, minutes, ignoreId).find((start) => start >= earliest) ??
    nearestFree(tasks, earliest, minutes, ignoreId)
  )
}

/** The scheduled task the clock is in, else the next one to come. */
export const currentTask = (tasks: ReadonlyArray<Task>, minute: number) => {
  const open = scheduledOf(tasks).filter((entry) => !entry.done)
  return (
    open.find((entry) => entry.start <= minute && minute < entry.start + entry.minutes) ??
    open.find((entry) => entry.start > minute) ??
    null
  )
}
