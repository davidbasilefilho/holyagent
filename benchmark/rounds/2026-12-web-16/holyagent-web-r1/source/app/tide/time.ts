import { DAY_END, DAY_START, type PlacedTask, STEP, type Task } from "./data"

const two = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as a clock time: 555 is "9:15" and 1440 is "24:00". */
export const clockTime = (minutes: number) => `${Math.floor(minutes / 60)}:${two(minutes % 60)}`

/** A span on the clock: "9:15–10:00". */
export const clockSpan = (start: number, minutes: number) =>
  `${clockTime(start)}–${clockTime(start + minutes)}`

/** A length in words: "1 h 30 min", "45 min". */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as a countdown: "44:09", or "1:16:12" from an hour up. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(whole % 60)}`
    : `${two(minutes)}:${two(whole % 60)}`
}

/** What a task's timer says: the time left, or how far it ran past its plan. */
export const timeLeft = (task: Task) => {
  const left = task.minutes * 60 - task.focused
  return { over: left < 0, text: countdown(Math.abs(left)), seconds: left }
}

/** The share of the plan that was focused, from 0 to 1. */
export const progress = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value))

export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP

export const isPlaced = (task: Task): task is PlacedTask => task.start !== null

/** The scheduled tasks in the order of the day. */
export const agenda = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isPlaced).toSorted((a, b) => a.start - b.start)

/** The first task that a span would run into, if any. */
export const clashAt = (tasks: ReadonlyArray<Task>, id: string, start: number, minutes: number) =>
  agenda(tasks).find(
    (task) => task.id !== id && start < task.start + task.minutes && task.start < start + minutes,
  )

/** The latest start that still ends within the day. */
export const lastStart = (minutes: number) => DAY_END - minutes

/** Every start of the day that fits the task, in order. */
export const freeStarts = (tasks: ReadonlyArray<Task>, id: string, minutes: number) => {
  const starts: Array<number> = []
  for (let start = DAY_START; start <= lastStart(minutes); start += STEP)
    if (clashAt(tasks, id, start, minutes) === undefined) starts.push(start)
  return starts
}

/** The first free start at or after `from`, else the last one before it. */
export const firstFit = (tasks: ReadonlyArray<Task>, id: string, minutes: number, from: number) => {
  const starts = freeStarts(tasks, id, minutes)
  return starts.find((start) => start >= from) ?? starts.at(-1) ?? null
}

/** The free start nearest to `wanted`, when one lies within `reach` minutes of it. */
export const nearestFit = (
  tasks: ReadonlyArray<Task>,
  id: string,
  minutes: number,
  wanted: number,
  reach: number,
) =>
  freeStarts(tasks, id, minutes)
    .filter((start) => Math.abs(start - wanted) <= reach)
    .toSorted((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0]

/** What today adds up to, for the headings. */
export const dayTotals = (tasks: ReadonlyArray<Task>) => {
  const placed = agenda(tasks)
  return {
    planned: placed.reduce((total, task) => total + task.minutes, 0),
    focused: Math.floor(tasks.reduce((total, task) => total + task.focused, 0) / 60),
    done: tasks.filter((task) => task.done).length,
    placed: placed.length,
    tasks: tasks.length,
  }
}
