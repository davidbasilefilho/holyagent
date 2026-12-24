/** The planned day runs from 06:00 to 24:00, in minutes from midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
/** Every start and length is a whole number of quarter hours. */
export const STEP = 15
export const MAX_MINUTES = 240

export type CategoryId = "deep" | "admin" | "people" | "health" | "home"

export const CATEGORIES: ReadonlyArray<{ readonly id: CategoryId; readonly name: string }> = [
  { id: "deep", name: "Deep work" },
  { id: "admin", name: "Admin" },
  { id: "people", name: "People" },
  { id: "health", name: "Health" },
  { id: "home", name: "Home" },
]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** The planned length, in minutes. */
  readonly minutes: number
  /** Minutes from midnight, or null while the task waits. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds focused so far. */
  readonly focused: number
}

export type TaskDraft = Pick<Task, "title" | "category" | "minutes" | "start">

export interface ScheduledTask extends Task {
  readonly start: number
}

export const isScheduled = (task: Task): task is ScheduledTask => task.start !== null

export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP

const clampStart = (start: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, start))

/** The task already holding any part of a slot, leaving out the task being moved. */
export const clashWith = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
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

const inDay = (start: number, minutes: number) => start >= DAY_START && start + minutes <= DAY_END

export const fits = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) => inDay(start, minutes) && clashWith(tasks, id, start, minutes) === undefined

/** The free start closest to the wanted one, or null when the day has no such gap. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  wanted: number,
  minutes: number,
) => {
  const from = clampStart(snap(wanted), minutes)
  for (let offset = 0; offset <= DAY_END - DAY_START; offset += STEP)
    for (const start of [from + offset, from - offset])
      if (fits(tasks, id, start, minutes)) return start
  return null
}

/**
 * Where a task held at a time would land: the closest free start, as long as that is still near the
 * pointer, or the time itself as a place that is taken.
 */
export const landing = (
  tasks: ReadonlyArray<Task>,
  task: Pick<Task, "id" | "minutes">,
  wanted: number,
) => {
  const near = nearestFree(tasks, task.id, wanted, task.minutes)
  const at = clampStart(snap(wanted), task.minutes)
  return near !== null && Math.abs(near - at) <= 75
    ? { start: near, valid: true }
    : { start: at, valid: false }
}

/** The first free start at or after the wanted one, else the closest one before it. */
export const firstFreeFrom = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  wanted: number,
  minutes: number,
) => {
  const from = clampStart(Math.floor(wanted / STEP) * STEP, minutes)
  return stepFree(tasks, id, from - STEP, minutes, 1) ?? nearestFree(tasks, id, from, minutes)
}

/** The next free start in one direction, which jumps over slots that are taken. */
export const stepFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  from: number,
  minutes: number,
  direction: 1 | -1,
) => {
  for (let start = from + direction * STEP; inDay(start, minutes); start += direction * STEP)
    if (fits(tasks, id, start, minutes)) return start
  return null
}
