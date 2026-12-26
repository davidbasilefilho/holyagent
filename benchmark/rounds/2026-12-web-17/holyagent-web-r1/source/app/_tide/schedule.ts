import type { Task } from "./data"
import { DAY_END, DAY_START, STEP } from "./time"

type Tasks = ReadonlyArray<Task>

const limit = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** The nearest quarter hour at which a task of this length still ends within the day. */
export const snap = (wanted: number, minutes: number) =>
  limit(Math.round(wanted / STEP) * STEP, DAY_START, DAY_END - minutes)

/** The scheduled task that a span would overlap, leaving out the task that is being placed. */
export const clashAt = (tasks: Tasks, id: string | null, start: number, minutes: number) =>
  tasks.find(
    (task) =>
      task.id !== id &&
      task.start !== null &&
      start < task.start + task.minutes &&
      task.start < start + minutes,
  )

/** Every start at which a task of this length fits. */
export const freeStarts = (tasks: Tasks, id: string | null, minutes: number) => {
  const starts: Array<number> = []
  for (let start = DAY_START; start + minutes <= DAY_END; start += STEP)
    if (clashAt(tasks, id, start, minutes) === undefined) starts.push(start)
  return starts
}

/** The free start closest to the wanted one, or null when the day has no room. */
export const nearestFree = (tasks: Tasks, id: string | null, minutes: number, wanted: number) =>
  freeStarts(tasks, id, minutes).reduce<number | null>(
    (best, start) =>
      best === null || Math.abs(start - wanted) < Math.abs(best - wanted) ? start : best,
    null,
  )

/** The first free start from a moment on, else the last one before it. */
export const firstFree = (tasks: Tasks, id: string | null, minutes: number, from: number) => {
  const starts = freeStarts(tasks, id, minutes)
  return starts.find((start) => start >= from) ?? starts.at(-1) ?? null
}

/** The next free start in a direction, or the current one at the end of the day. */
export const stepFree = (
  tasks: Tasks,
  id: string | null,
  minutes: number,
  from: number,
  steps: number,
) => {
  const starts = freeStarts(tasks, id, minutes)
  const wanted = from + steps * STEP
  const found =
    steps > 0
      ? starts.find((start) => start >= wanted)
      : starts.findLast((start) => start <= wanted)
  return found ?? (steps > 0 ? starts.at(-1) : starts[0]) ?? from
}

/** Where a view of the day opens: now, kept between the first and the last scheduled task. */
export const openingMinute = (tasks: Tasks, minute: number) => {
  const scheduled = tasks.flatMap((task) =>
    task.start === null ? [] : [{ start: task.start, end: task.start + task.minutes }],
  )
  const first = Math.min(...scheduled.map((task) => task.start), DAY_END)
  const last = Math.max(...scheduled.map((task) => task.end), DAY_START)
  return first > last ? limit(minute, DAY_START, DAY_END) : limit(minute, first, last)
}
