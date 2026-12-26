import { DAY_END, DAY_START, type Minute, SLOT, type Task } from "./data"

const two = (value: number) => String(value).padStart(2, "0")

/** A time of day: 620 is "10:20". */
export const clock = (minute: Minute) => {
  const whole = Math.floor(minute)
  return `${two(Math.floor(whole / 60) % 24)}:${two(whole % 60)}`
}

/** Where a task sits: "10:00–11:30". */
export const span = (start: Minute, duration: number) =>
  `${clock(start)}–${clock(start + duration)}`

/** The same span for a screen reader, which reads a dash badly. */
export const spokenSpan = (start: Minute, duration: number) =>
  `${clock(start)} to ${clock(start + duration)}`

/** A length of time in words: "45 min", "2 h", "1 h 30 min". */
export const amount = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A length of time for a column of figures: "3:05". */
export const hoursMinutes = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${two(whole % 60)}`
}

/** The readout of the timer in minutes and seconds: "71:42". */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}

/** Seconds of the plan still to focus on. */
export const remaining = (task: Task) => Math.max(0, task.duration * 60 - task.focused)

/** How much of its plan a task has been focused on, from 0 to 1. */
export const progress = (task: Task) => Math.min(1, task.focused / (task.duration * 60))

export const snap = (minute: number) => Math.round(minute / SLOT) * SLOT

/** Keeps a span of this length inside the hours the timeline shows. */
export const clampToDay = (start: number, duration: number) =>
  Math.min(DAY_END - duration, Math.max(DAY_START, start))

/** The task already in the way of a span, if there is one. */
export const blocker = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: Minute,
  duration: number,
) =>
  tasks.find(
    (other) =>
      other.id !== id &&
      other.start !== null &&
      start < other.start + other.duration &&
      other.start < start + duration,
  )

/** Every start at which a task of this length fits, in order. */
export const freeStarts = (tasks: ReadonlyArray<Task>, id: string | null, duration: number) => {
  const starts: Array<Minute> = []
  for (let start = DAY_START; start + duration <= DAY_END; start += SLOT)
    if (blocker(tasks, id, start, duration) === undefined) starts.push(start)
  return starts
}

/** The free start nearest to the wanted one, or null when the day has no room. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  wanted: Minute,
  duration: number,
) => {
  const goal = clampToDay(snap(wanted), duration)
  return freeStarts(tasks, id, duration).reduce<Minute | null>(
    (best, start) =>
      best === null || Math.abs(start - goal) < Math.abs(best - goal) ? start : best,
    null,
  )
}

/** The first free start from a moment on, else the last one before it. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  from: Minute,
  duration: number,
) => {
  const starts = freeStarts(tasks, id, duration)
  return starts.find((start) => start >= from) ?? starts.at(-1) ?? null
}

/** The next free start in a direction, or the present one when there is none. */
export const stepFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: Minute,
  duration: number,
  delta: number,
) => {
  const goal = clampToDay(start + delta, duration)
  const starts = freeStarts(tasks, id, duration)
  return delta > 0
    ? (starts.find((free) => free >= goal && free > start) ?? start)
    : (starts.findLast((free) => free <= goal && free < start) ?? start)
}
