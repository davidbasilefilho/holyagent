/** The planning rules every vision shares: times, lengths, collisions and free slots. */

export const CATEGORY_IDS = ["studio", "admin", "errands", "health", "learning"] as const
export type CategoryId = (typeof CATEGORY_IDS)[number]

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, a multiple of {@link QUARTER}. */
  readonly duration: number
  /** Start in minutes after midnight, or null while the task waits to be scheduled. */
  readonly start: number | null
  /** Seconds focused so far. */
  readonly focused: number
  readonly done: boolean
}

export interface ScheduledTask extends Task {
  readonly start: number
}

/** Everything snaps to a quarter of an hour. */
export const QUARTER = 15
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const MAX_DURATION = 4 * 60

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value))

const pad = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as a time of day: 630 is "10:30". */
export const clock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

/** A span of the day for the eye: "10:00–11:30". */
export const span = (start: number, duration: number) =>
  `${clock(start)}–${clock(start + duration)}`

/** A span of the day for a screen reader: "10:00 to 11:30". */
export const spokenSpan = (start: number, duration: number) =>
  `${clock(start)} to ${clock(start + duration)}`

/** A length in minutes: "1 h 30 min", "45 min". */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A countdown in seconds: "57:00", or "1:40:00" from a hundred minutes up. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  const minutes = Math.floor(whole / 60)
  if (minutes < 100) return `${pad(minutes)}:${pad(whole % 60)}`
  return `${Math.floor(minutes / 60)}:${pad(minutes % 60)}:${pad(whole % 60)}`
}

export const remaining = (task: Task) => Math.max(0, task.duration * 60 - task.focused)

/** The share of its planned time a task has been focused, from 0 to 1. */
export const progress = (task: Task) => clamp(task.focused / (task.duration * 60), 0, 1)

export const isScheduled = (task: Task): task is ScheduledTask => task.start !== null

export const scheduled = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).sort((a, b) => a.start - b.start)

export const waiting = (tasks: ReadonlyArray<Task>) => tasks.filter((task) => !isScheduled(task))

/** The scheduled task that a run of time would overlap, other than the task `id` itself. */
export const collision = (
  tasks: ReadonlyArray<Task>,
  id: string,
  start: number,
  duration: number,
): ScheduledTask | undefined =>
  scheduled(tasks).find(
    (task) => task.id !== id && start < task.start + task.duration && task.start < start + duration,
  )

/** Snaps minutes to the nearest quarter at which a task of `duration` still fits in the day. */
export const snap = (minutes: number, duration: number) =>
  clamp(Math.round(minutes / QUARTER) * QUARTER, DAY_START, DAY_END - duration)

/** The first free start at or after `from`, or null when the rest of the day is full. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  id: string,
  duration: number,
  from: number,
): number | null => {
  let start = Math.max(DAY_START, Math.ceil(from / QUARTER) * QUARTER)
  while (start + duration <= DAY_END) {
    const blocker = collision(tasks, id, start, duration)
    if (blocker === undefined) return start
    start = blocker.start + blocker.duration
  }
  return null
}

/** The free start closest to `start`, looking up to `reach` minutes either way, or null. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  id: string,
  duration: number,
  start: number,
  reach: number,
): number | null => {
  for (let offset = 0; offset <= reach; offset += QUARTER)
    for (const candidate of [start - offset, start + offset])
      if (
        candidate >= DAY_START &&
        candidate + duration <= DAY_END &&
        collision(tasks, id, candidate, duration) === undefined
      )
        return candidate
  return null
}

/** Why a slot is taken, in words. */
export const overlapReason = (blocker: ScheduledTask) =>
  `Overlaps ${blocker.title}, ${spokenSpan(blocker.start, blocker.duration)}`

export interface Totals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
}

interface Countable {
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

/** Sums planned and focused minutes and counts what is done. */
export const totals = (entries: ReadonlyArray<Countable>): Totals =>
  entries.reduce<Totals>(
    (sum, entry) => ({
      planned: sum.planned + entry.planned,
      focused: sum.focused + entry.focused,
      done: sum.done + (entry.done ? 1 : 0),
      count: sum.count + 1,
    }),
    { planned: 0, focused: 0, done: 0, count: 0 },
  )

/** The totals of today's scheduled tasks, in minutes. */
export const dayTotals = (tasks: ReadonlyArray<Task>) =>
  totals(
    scheduled(tasks).map((task) => ({
      planned: task.duration,
      focused: task.focused / 60,
      done: task.done,
    })),
  )

/** The share of the plan that was focused, from 0 to 1. */
export const share = (sum: Totals) =>
  sum.planned === 0 ? 0 : clamp(sum.focused / sum.planned, 0, 1)

export const percent = (fraction: number) => `${Math.round(fraction * 100)}%`
