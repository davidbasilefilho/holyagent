import { DAY_END, DAY_START, STEP, type Task } from "./data"

const two = (value: number) => String(value).padStart(2, "0")

/** A minute of the day as a time: 615 is "10:15". */
export const clock = (minute: number) => `${two(Math.floor(minute / 60))}:${two(minute % 60)}`

/** A span of the day: "10:15 to 11:45". */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length in words short enough for a label: "1 h 30 min". */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as the timer shows them: minutes and seconds, "81:30". */
export const countdown = (seconds: number) =>
  `${two(Math.floor(seconds / 60))}:${two(Math.floor(seconds) % 60)}`

/** Seconds of the plan still to focus. */
export const remaining = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

/** How much of the plan has been focused, 0 to 1. */
export const progress = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

export type Scheduled = Task & { readonly start: number }

export const isScheduled = (task: Task): task is Scheduled => task.start !== null

/** The scheduled tasks in the order of the day. */
export const scheduledOf = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

export const waitingOf = (tasks: ReadonlyArray<Task>) => tasks.filter((task) => task.start === null)

/** Rounds to the quarter-hour grid and keeps a task of this length inside the day. */
export const fitToDay = (minute: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(minute / STEP) * STEP))

/** The task already standing where `minutes` from `start` would go, if any. */
export const conflictAt = (
  tasks: ReadonlyArray<Task>,
  id: string | undefined,
  start: number,
  minutes: number,
) =>
  tasks
    .filter(isScheduled)
    .find(
      (task) => task.id !== id && start < task.start + task.minutes && task.start < start + minutes,
    )

/** Why a task cannot go somewhere, or null when it can. */
export const reasonAgainst = (
  tasks: ReadonlyArray<Task>,
  id: string | undefined,
  start: number,
  minutes: number,
) => {
  if (start < DAY_START || start + minutes > DAY_END) return "That runs past the end of the day"
  const other = conflictAt(tasks, id, start, minutes)
  return other === undefined ? null : `Overlaps ${other.title}, ${span(other.start, other.minutes)}`
}

/** The first free start from `from` on, going later or earlier, or null when there is none. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  task: { readonly id?: string; readonly minutes: number },
  from: number,
  direction: 1 | -1 = 1,
) => {
  const first = direction === 1 ? Math.max(DAY_START, from) : Math.min(DAY_END - task.minutes, from)
  for (
    let start = first;
    start >= DAY_START && start + task.minutes <= DAY_END;
    start += STEP * direction
  )
    if (reasonAgainst(tasks, task.id, start, task.minutes) === null) return start
  return null
}

/** The free start nearest to `start`, at most `reach` minutes away, or null. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  task: Task,
  start: number,
  reach: number,
) => {
  for (let away = 0; away <= reach; away += STEP)
    for (const candidate of [start + away, start - away])
      if (reasonAgainst(tasks, task.id, candidate, task.minutes) === null) return candidate
  return null
}

/** The quarter of an hour the clock is in. */
export const quarterOf = (seconds: number) => Math.floor(seconds / 60 / STEP) * STEP

/** The day so far: minutes planned and focused, tasks done, of what is scheduled. */
export const dayFigures = (tasks: ReadonlyArray<Task>) => {
  const scheduled = tasks.filter(isScheduled)
  const planned = scheduled.reduce((total, task) => total + task.minutes, 0)
  const focused = Math.floor(tasks.reduce((total, task) => total + task.focused, 0) / 60)
  return {
    planned,
    focused,
    share: planned === 0 ? 0 : Math.min(1, focused / planned),
    done: scheduled.filter((task) => task.done).length,
    tasks: scheduled.length,
  }
}
