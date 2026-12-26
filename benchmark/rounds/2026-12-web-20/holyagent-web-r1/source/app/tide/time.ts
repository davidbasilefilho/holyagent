import { CATEGORIES, PAST_DAYS, type PastTask, type Task } from "./data"

/** Tasks start and end on quarter hours. */
export const STEP = 15
/** The day a timeline shows, in minutes after midnight: 06:00 to 24:00. */
export const DAY_START = 360
export const DAY_END = 1440
export const DAY_LENGTH = DAY_END - DAY_START
/** Every full hour of the day, its end included, in minutes after midnight. */
export const HOURS = Array.from(
  { length: DAY_LENGTH / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)

const pad = (value: number) => String(value).padStart(2, "0")

/** `555` as `09:15`. */
export const clock = (minute: number) =>
  `${pad(Math.floor(minute / 60))}:${pad(Math.floor(minute % 60))}`

export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** `90` as `1 h 30 min`. */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** `90` as `1:30`, for columns of figures. */
export const hoursOf = (minutes: number) =>
  `${Math.floor(Math.round(minutes) / 60)}:${pad(Math.round(minutes) % 60)}`

/** Seconds as `42:07`, rounded up so that a countdown only shows zero when it is over. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

export const percent = (share: number) => `${Math.round(share * 100)}%`

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value))

/** Where a minute lies in the day, from 0 to 1. */
export const dayShare = (minute: number) => clamp((minute - DAY_START) / DAY_LENGTH, 0, 1)

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

export const dateParts = (now: number, offset = 0) => {
  const date = new Date(now)
  date.setDate(date.getDate() + offset)
  return {
    weekday: WEEKDAYS[date.getDay()] ?? "",
    day: date.getDate(),
    month: MONTHS[date.getMonth()] ?? "",
    year: date.getFullYear(),
  }
}

/** Minutes after midnight, with seconds as a fraction. */
export const minuteOf = (now: number) => {
  const date = new Date(now)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

// Finding room: tasks never overlap.

type Placed = Pick<Task, "id" | "start" | "minutes" | "title">

/** The task a slot would overlap, if any. */
export const clashOf = <T extends Placed>(
  tasks: ReadonlyArray<T>,
  start: number,
  minutes: number,
  ignore?: string,
) =>
  tasks.find(
    (task) =>
      task.id !== ignore &&
      task.start !== null &&
      task.start < start + minutes &&
      start < task.start + task.minutes,
  )

/** Snaps to a quarter hour that keeps the whole task inside the day. */
export const snap = (minute: number, minutes: number) =>
  clamp(Math.round(minute / STEP) * STEP, DAY_START, DAY_END - minutes)

/** The next start in a direction where the task fits, or undefined at the end of the day. */
export const nextFit = (
  tasks: ReadonlyArray<Placed>,
  from: number,
  minutes: number,
  ignore: string | undefined,
  step: number,
) => {
  for (let start = from; start >= DAY_START && start + minutes <= DAY_END; start += step)
    if (clashOf(tasks, start, minutes, ignore) === undefined) return start
  return undefined
}

/** The free start closest to `start`, at most `reach` minutes away. */
export const fitNear = (
  tasks: ReadonlyArray<Placed>,
  start: number,
  minutes: number,
  ignore: string | undefined,
  reach: number,
) => {
  for (let away = 0; away <= reach; away += STEP)
    for (const candidate of [start - away, start + away])
      if (
        candidate >= DAY_START &&
        candidate + minutes <= DAY_END &&
        clashOf(tasks, candidate, minutes, ignore) === undefined
      )
        return candidate
  return undefined
}

/** The first free start from `minute` on, or failing that the first one of the day. */
export const firstFit = (
  tasks: ReadonlyArray<Placed>,
  minute: number,
  minutes: number,
  ignore?: string,
) => {
  const from = clamp(Math.floor(minute / STEP) * STEP, DAY_START, DAY_END)
  return (
    nextFit(tasks, from, minutes, ignore, STEP) ?? nextFit(tasks, DAY_START, minutes, ignore, STEP)
  )
}

// The week: six example days, and today as it goes.

export interface WeekDay {
  readonly key: number
  readonly weekday: string
  readonly date: string
  readonly today: boolean
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
  readonly share: number
  readonly tasks: ReadonlyArray<PastTask>
}

const sum = (tasks: ReadonlyArray<PastTask>, of: (task: PastTask) => number) =>
  tasks.reduce((total, task) => total + of(task), 0)

const shareOf = (part: number, whole: number) => (whole === 0 ? 0 : part / whole)

export const weekOf = (now: number, tasks: ReadonlyArray<Task>) => {
  const today = tasks
    .filter((task) => task.start !== null)
    .map((task) => ({ ...task, focused: task.focused / 60 }))
  const days = [...PAST_DAYS, today].map((day, index): WeekDay => {
    const parts = dateParts(now, index - PAST_DAYS.length)
    const planned = sum(day, (task) => task.minutes)
    const focused = sum(day, (task) => task.focused)
    return {
      key: index,
      weekday: parts.weekday,
      date: `${parts.day} ${parts.month}`,
      today: index === PAST_DAYS.length,
      planned,
      focused,
      done: day.filter((task) => task.done).length,
      count: day.length,
      share: shareOf(focused, planned),
      tasks: day,
    }
  })
  const all = days.flatMap((day) => day.tasks)
  const planned = sum(all, (task) => task.minutes)
  const focused = sum(all, (task) => task.focused)
  return {
    days,
    planned,
    focused,
    share: shareOf(focused, planned),
    done: all.filter((task) => task.done).length,
    count: all.length,
    best: days.reduce((best, day) => (day.share > best.share ? day : best)),
    categories: CATEGORIES.map(({ id, label }) => {
      const own = sum(
        all.filter((task) => task.category === id),
        (task) => task.focused,
      )
      return { id, label, focused: own, share: shareOf(own, focused) }
    }).toSorted((a, b) => b.focused - a.focused),
    range: `${days[0]?.date ?? ""} to ${days.at(-1)?.date ?? ""}`,
  }
}
