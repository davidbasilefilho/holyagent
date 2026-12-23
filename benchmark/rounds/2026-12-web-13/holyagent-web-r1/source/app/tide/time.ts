/** The step tasks snap to on every timeline, in minutes. */
export const STEP = 15

/** The end of the day, in minutes since midnight. */
export const DAY_END = 24 * 60

/** The hour a day opens at, in minutes since midnight, unless someone is up earlier. */
export const DAY_START = 6 * 60

const pad = (value: number) => String(value).padStart(2, "0")

/** Minutes since midnight as a clock time: 555 is "09:15", the end of the day is "24:00". */
export const clock = (minutes: number) => {
  const whole = Math.floor(minutes)
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** A span of the day as two clock times. */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length in minutes in words, kept on one line: "45 min", "1 h", "1 h 30 min". */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest}\u00a0min`
  return rest === 0 ? `${hours}\u00a0h` : `${hours}\u00a0h\u00a0${rest}\u00a0min`
}

/** Seconds as a countdown readout: "24:05", or "1:29:48" from an hour up. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  return hours === 0
    ? `${pad(minutes)}:${pad(whole % 60)}`
    : `${hours}:${pad(minutes)}:${pad(whole % 60)}`
}

export const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high)

export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP

const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", options).format(date)

export const weekday = (date: Date) => format(date, { weekday: "long" })
export const weekdayShort = (date: Date) => format(date, { weekday: "short" })
export const dayAndMonth = (date: Date) => format(date, { day: "numeric", month: "long" })
export const monthAndYear = (date: Date) => format(date, { month: "long", year: "numeric" })
export const dayAndMonthShort = (date: Date) => format(date, { day: "numeric", month: "short" })

/** The whole hours a timeline that opens at `start` labels, its end included. */
export const hoursFrom = (start: number) =>
  Array.from(
    { length: DAY_END / 60 - Math.floor(start / 60) + 1 },
    (_, index) => Math.floor(start / 60) + index,
  )
