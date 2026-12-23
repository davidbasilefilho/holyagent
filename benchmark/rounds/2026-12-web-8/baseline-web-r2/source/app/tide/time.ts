/** Times of day are minutes from midnight; the clock is seconds from midnight. */

/** The first hour every timeline shows, in minutes from midnight. */
export const DAY_START = 6 * 60
/** The end of the last hour every timeline shows, in minutes from midnight. */
export const DAY_END = 24 * 60
/** The grid tasks snap to, in minutes. */
export const SLOT = 15

/** The hours of the day a timeline draws, 6 to 23. */
export const HOURS: ReadonlyArray<number> = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START / 60 + index,
)

const pad = (value: number) => String(value).padStart(2, "0")

/** `615` as `10:15`. */
export const clock = (minutes: number) => {
  const whole = Math.floor(minutes)
  return `${pad(Math.floor(whole / 60) % 24)}:${pad(whole % 60)}`
}

/** A span as `10:15–11:45`. */
export const span = (start: number, minutes: number) => `${clock(start)}–${clock(start + minutes)}`

/** A span in words, for screen readers: `10:15 to 11:45`. */
export const spokenSpan = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** `435` as `7 h 15 min`. */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as a countdown, `81:36`: minutes and seconds, however many minutes there are. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** A countdown in words, for screen readers. */
export const spokenCountdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(whole / 60)} minutes ${whole % 60} seconds left`
}

export const snap = (minutes: number) => Math.round(minutes / SLOT) * SLOT

export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value))

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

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
] as const

export interface CalendarDay {
  readonly weekday: string
  /** 0 for Sunday to 6 for Saturday. */
  readonly weekdayIndex: number
  readonly day: number
  readonly month: string
  readonly year: number
}

const DAY_MS = 86_400_000

/**
 * The calendar day `offset` days from `iso` (`2026-12-22`). Counted in UTC, so the server that
 * builds the page and the browser that reads it always agree.
 */
export const calendarDay = (iso: string, offset = 0): CalendarDay => {
  const [year = 2026, month = 1, day = 1] = iso.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day) + offset * DAY_MS)
  const weekdayIndex = date.getUTCDay()
  return {
    weekday: WEEKDAYS[weekdayIndex] ?? "Monday",
    weekdayIndex,
    day: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()] ?? "January",
    year: date.getUTCFullYear(),
  }
}
