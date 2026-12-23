import { DAY_END, DAY_START, SLOT, type Task } from "./data"

const pad = (value: number) => String(value).padStart(2, "0")

/** Minutes since midnight as a time of day: `9:05` is `09:05`, midnight at the end is `24:00`. */
export const timeOf = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(Math.floor(minutes) % 60)}`

/** A span of the day, `10:00 to 11:30`. */
export const spanOf = (start: number, minutes: number) =>
  `${timeOf(start)} to ${timeOf(start + minutes)}`

/** A length in words, `1 h 30 min`. */
export const lengthOf = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as the timer shows them, `68:00`. */
export const timerOf = (seconds: number) =>
  `${pad(Math.floor(seconds / 60))}:${pad(Math.floor(seconds) % 60)}`

/** Seconds since midnight as a clock, `10:24:07`. */
export const clockOf = (seconds: number) => `${timeOf(seconds / 60)}:${pad(seconds % 60)}`

/** Seconds left of a task's plan. */
export const leftOf = (task: Task) => Math.max(0, task.minutes * 60 - task.focused)

/** The share of a task's plan that was focused, 0 to 1. */
export const shareOf = (task: Task) => Math.min(1, task.focused / (task.minutes * 60))

export type Scheduled = Task & { readonly start: number }

export const isScheduled = (task: Task): task is Scheduled => task.start !== null

/** The tasks on the timeline, in order of time. */
export const agendaOf = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

/** The task a span would overlap, if any. */
export const conflictOf = (
  tasks: ReadonlyArray<Task>,
  id: string | undefined,
  start: number,
  minutes: number,
) =>
  tasks
    .filter(isScheduled)
    .find(
      (other) =>
        other.id !== id && start < other.start + other.minutes && other.start < start + minutes,
    )

/** `start` moved onto the quarter hour and into the day. */
export const clampStart = (start: number, minutes: number) =>
  Math.max(DAY_START, Math.min(DAY_END - minutes, Math.round(start / SLOT) * SLOT))

/** The free start nearest to `start`, or null when the day has no room left. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string | undefined,
  start: number,
  minutes: number,
) => {
  const from = clampStart(start, minutes)
  for (let offset = 0; offset <= DAY_END - DAY_START; offset += SLOT) {
    for (const candidate of [from + offset, from - offset]) {
      const inside = candidate >= DAY_START && candidate + minutes <= DAY_END
      if (inside && conflictOf(tasks, id, candidate, minutes) === undefined) return candidate
    }
  }
  return null
}

/** The first free start from `start` in one direction, or null when there is none. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  id: string | undefined,
  start: number,
  minutes: number,
  direction: 1 | -1 = 1,
) => {
  for (
    let candidate = clampStart(start, minutes);
    candidate >= DAY_START && candidate + minutes <= DAY_END;
    candidate += SLOT * direction
  ) {
    if (conflictOf(tasks, id, candidate, minutes) === undefined) return candidate
  }
  return null
}

/** The day's totals: minutes planned, minutes focused, tasks done and tasks on the timeline. */
export const dayTotals = (tasks: ReadonlyArray<Task>) => {
  const agenda = agendaOf(tasks)
  const counted = tasks.filter((task) => task.start !== null || task.done || task.focused > 0)
  return {
    planned: agenda.reduce((total, task) => total + task.minutes, 0),
    focused: counted.reduce((total, task) => total + task.focused, 0) / 60,
    done: counted.filter(({ done }) => done).length,
    tasks: counted.length,
  }
}
