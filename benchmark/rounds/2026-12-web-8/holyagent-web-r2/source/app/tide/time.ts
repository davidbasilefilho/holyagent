import { useSyncExternalStore } from "react"

import { CATEGORIES, DAY_END, DAY_START, LAST_WEEK, type PastTask, SLOT } from "./data"

const pad = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as a 24-hour time: 640 is "10:40". */
export const clock = (minutes: number) => {
  const whole = Math.floor(minutes + 1e-6)
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** A length of time in words: 75 is "1 h 15 min". */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Minutes left as a countdown: 55.5 is "55:30". */
export const countdown = (minutes: number) => {
  const seconds = Math.max(0, Math.ceil(minutes * 60 - 1e-6))
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`
}

export const snap = (minutes: number) => Math.round(minutes / SLOT) * SLOT

export const clampStart = (start: number, duration: number) =>
  Math.min(DAY_END - duration, Math.max(DAY_START, start))

export const HOURS: ReadonlyArray<number> = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START / 60 + index,
)

const never = () => () => undefined

const localDate = () => {
  const today = new Date()
  return `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
}

/** Today as YYYY-MM-DD: the day the page was built until it wakes up, then the reader's own. */
export const useToday = (builtOn: string) => useSyncExternalStore(never, localDate, () => builtOn)

const DAY_MS = 24 * 60 * 60 * 1000

const part = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(
    new Date(`${iso}T00:00:00Z`),
  )

export const dateParts = (iso: string) => ({
  weekday: part(iso, { weekday: "long" }),
  weekdayShort: part(iso, { weekday: "short" }),
  day: part(iso, { day: "numeric" }),
  month: part(iso, { month: "long" }),
  monthShort: part(iso, { month: "short" }),
  year: part(iso, { year: "numeric" }),
})

export interface PastDay {
  readonly iso: string
  readonly weekday: string
  readonly short: string
  readonly date: string
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

/** The last full week, Monday to Sunday, before the week `today` is in. */
export const lastWeek = (today: string): ReadonlyArray<PastDay> => {
  const date = new Date(`${today}T00:00:00Z`)
  const sinceMonday = (date.getUTCDay() + 6) % 7
  const monday = date.getTime() - (sinceMonday + 7) * DAY_MS
  return LAST_WEEK.map((tasks, index) => {
    const iso = new Date(monday + index * DAY_MS).toISOString().slice(0, 10)
    const parts = dateParts(iso)
    return {
      iso,
      weekday: parts.weekday,
      short: parts.weekdayShort,
      date: `${parts.day} ${parts.monthShort}`,
      tasks,
      planned: sum(tasks.map((task) => task.planned)),
      focused: sum(tasks.map((task) => task.focused)),
      done: tasks.filter((task) => task.done).length,
    }
  })
}

export const weekTotals = (days: ReadonlyArray<PastDay>) => ({
  planned: sum(days.map((day) => day.planned)),
  focused: sum(days.map((day) => day.focused)),
  done: sum(days.map((day) => day.done)),
  tasks: sum(days.map((day) => day.tasks.length)),
})

/** Focus by category over the week, the largest first. */
export const focusByCategory = (days: ReadonlyArray<PastDay>) =>
  CATEGORIES.map((category) => ({
    category,
    focused: sum(
      days.flatMap((day) =>
        day.tasks.filter((task) => task.category === category).map((task) => task.focused),
      ),
    ),
  })).toSorted((a, b) => b.focused - a.focused)

/** The day of the week with the most focus. */
export const bestDay = (days: ReadonlyArray<PastDay>) =>
  days.reduce<PastDay | undefined>(
    (best, day) => (best === undefined || day.focused > best.focused ? day : best),
    undefined,
  )
