import { DAY_END, DAY_START, STEP, type Task } from "./data"

const two = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as `09:30`. */
export const clock = (minutes: number) =>
  `${two(Math.floor(minutes / 60))}:${two(Math.floor(minutes % 60))}`

/** Minutes as `1 h 30 min`, `45 min` or `2 h`. */
export const span = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as a timer reads them: `44:59`, or `1:17:59` from an hour up. */
export const timer = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  const hours = Math.floor(whole / 3600)
  const rest = `${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`
  return hours === 0 ? rest : `${hours}:${rest}`
}

/** The planned range of a scheduled task, `10:30 to 12:00`. */
export const range = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** Seconds left of the plan: negative once a task runs over. */
export const remaining = (task: Task) => task.minutes * 60 - task.focused

/** The share of the plan already focused, from 0 to 1. */
export const progress = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP

export const clampStart = (start: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, start))

export interface Slot {
  /** The task being placed, left out of its own way. */
  readonly id: string | undefined
  readonly minutes: number
}

/** The first task in the way of `slot` at `start`, if any. */
export const blockerAt = (tasks: ReadonlyArray<Task>, slot: Slot, start: number) =>
  tasks.find(
    (task) =>
      task.id !== slot.id &&
      task.start !== null &&
      start < task.start + task.minutes &&
      task.start < start + slot.minutes,
  )

/** Every start on the grid where `slot` fits. */
export const freeStarts = (tasks: ReadonlyArray<Task>, slot: Slot) => {
  const starts: Array<number> = []
  for (let start = DAY_START; start + slot.minutes <= DAY_END; start += STEP)
    if (blockerAt(tasks, slot, start) === undefined) starts.push(start)
  return starts
}

/** The free start closest to `wanted`, or null when the day has no room. */
export const nearestFree = (tasks: ReadonlyArray<Task>, slot: Slot, wanted: number) =>
  freeStarts(tasks, slot).reduce<number | null>(
    (best, start) =>
      best === null || Math.abs(start - wanted) < Math.abs(best - wanted) ? start : best,
    null,
  )

/** The first free start from `wanted` on, else the closest one before it. */
export const nextFree = (tasks: ReadonlyArray<Task>, slot: Slot, wanted: number) =>
  freeStarts(tasks, slot).find((start) => start >= wanted) ?? nearestFree(tasks, slot, wanted)

/** Where a moment lies in the day, from 0 at its start to 1 at its end. */
export const dayShare = (minutes: number) =>
  Math.min(1, Math.max(0, (minutes - DAY_START) / (DAY_END - DAY_START)))

export const HOURS: ReadonlyArray<number> = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)
