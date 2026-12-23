"use client"

import { useSyncExternalStore } from "react"

import { EXAMPLE_NOW } from "./data"

const pad = (value: number) => String(value).padStart(2, "0")

/** Minutes from midnight as `09:45`; midnight at the end of the day is `24:00`. */
export const clockTime = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(Math.floor(minutes % 60))}`

export const span = (start: number, minutes: number) =>
  `${clockTime(start)} to ${clockTime(start + minutes)}`

/** A length in minutes in words: `45 min`, `1 h`, `1 h 30 min`. */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as a timer readout, `67:05`. */
export const timer = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

export const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.min(100, Math.round((part / whole) * 100))

/** The example clock: seconds from midnight, starting at {@link EXAMPLE_NOW} on the first use. */
let origin: number | undefined
let shown = EXAMPLE_NOW
let ticking: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()

/** The exact time on the example clock. */
export const readClock = () =>
  origin === undefined ? EXAMPLE_NOW : EXAMPLE_NOW + (performance.now() - origin) / 1000

const tick = () => {
  const next = Math.floor(readClock())
  if (next === shown) return
  shown = next
  for (const listener of listeners) listener()
}

const subscribeClock = (listener: () => void) => {
  if (listeners.size === 0) {
    origin = performance.now()
    shown = EXAMPLE_NOW
    ticking = setInterval(tick, 200)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) clearInterval(ticking)
  }
}

/** The time on the example clock in whole seconds, updated every second. */
export const useClock = () =>
  useSyncExternalStore(
    subscribeClock,
    () => shown,
    () => EXAMPLE_NOW,
  )

const DAY_MS = 86_400_000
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

export interface CalendarDate {
  readonly weekday: string
  readonly day: number
  readonly month: string
  readonly year: number
}

/** A calendar day counted in whole days, so a date has no time of day and no zone. */
export const localDay = () => {
  const now = new Date()
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS)
}

export const calendarDate = (day: number): CalendarDate => {
  const date = new Date(day * DAY_MS)
  return {
    weekday: WEEKDAYS[date.getUTCDay()] ?? "",
    day: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()] ?? "",
    year: date.getUTCFullYear(),
  }
}

const never = () => () => undefined

/** Today, starting from the day the page was built so the first render matches the export. */
export const useToday = (builtOn: number) => useSyncExternalStore(never, localDay, () => builtOn)

/** The seven dates of last week, Monday first. */
export const lastWeekDates = (today: number) => {
  const sinceMonday = (new Date(today * DAY_MS).getUTCDay() + 6) % 7
  return Array.from({ length: 7 }, (_, index) => calendarDate(today - sinceMonday - 7 + index))
}

/** Last week as a range, `14 to 20 December` or `28 December to 3 January`. */
export const lastWeekLabel = (today: number) => {
  const dates = lastWeekDates(today)
  const first = dates[0]
  const last = dates[6]
  if (first === undefined || last === undefined) return ""
  const start = first.month === last.month ? `${first.day}` : `${first.day} ${first.month}`
  return `${start} to ${last.day} ${last.month}`
}
