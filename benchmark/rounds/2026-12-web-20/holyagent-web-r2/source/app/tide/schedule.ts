import { DAY_END, STEP, type Task } from "./data"

const overlaps = (start: number, minutes: number, task: Task) =>
  task.start !== null && start < task.start + task.minutes && task.start < start + minutes

/** The scheduled task that a task of `minutes` would run into at `start`, if there is one. */
export const blockerAt = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) => tasks.find((task) => task.id !== id && overlaps(start, minutes, task)) ?? null

/** `start` moved onto a step and into the day, so a task of `minutes` ends before midnight. */
export const snap = (start: number, minutes: number, dayStart: number) =>
  Math.min(Math.max(Math.round(start / STEP) * STEP, dayStart), DAY_END - minutes)

/** Every start at which a task of `minutes` fits today, in order. */
export const freeStarts = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  minutes: number,
  dayStart: number,
) => {
  const starts: Array<number> = []
  for (let start = dayStart; start + minutes <= DAY_END; start += STEP)
    if (blockerAt(tasks, id, start, minutes) === null) starts.push(start)
  return starts
}

/** The free start closest to `start` and no more than `reach` minutes from it, or null. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
  dayStart: number,
  reach: number,
) => {
  let best: number | null = null
  for (const free of freeStarts(tasks, id, minutes, dayStart))
    if (
      Math.abs(free - start) <= reach &&
      (best === null || Math.abs(free - start) < Math.abs(best - start))
    )
      best = free
  return best
}

/** The first free start from `minute` on, or the last one before it when the evening is full. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  minutes: number,
  dayStart: number,
  minute: number,
) => {
  const free = freeStarts(tasks, id, minutes, dayStart)
  return free.find((start) => start >= minute) ?? free.at(-1) ?? null
}
