/** The length of one slot, in minutes: tasks start and end on a quarter hour. */
export const SLOT = 15

/** The first minute of the planned day, 06:00, counted from midnight. */
export const DAY_START = 6 * 60

/** The end of the planned day, 24:00, counted from midnight. */
export const DAY_END = 24 * 60

/** How many minutes the planned day holds. */
export const DAY_LENGTH = DAY_END - DAY_START

/** The full hours of the planned day, 6 to 23. */
export const HOURS: ReadonlyArray<number> = Array.from(
  { length: DAY_LENGTH / 60 },
  (_, index) => DAY_START / 60 + index,
)

const two = (value: number) => String(value).padStart(2, "0")

/** A minute of the day as a clock time, such as `09:15`. */
export const clock = (minute: number) => `${two(Math.floor(minute / 60))}:${two(minute % 60)}`

/** The start and end of a stretch of the day, such as `09:15–10:00`. */
export const span = (start: number, minutes: number) => `${clock(start)}–${clock(start + minutes)}`

/** The start and end of a stretch in words, for a screen reader. */
export const spanInWords = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A number of minutes in short, such as `1 h 30 min`, `2 h` or `45 min`. */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A number of minutes as hours and minutes, such as `6:15`. */
export const hoursAndMinutes = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${two(whole % 60)}`
}

/** A number of seconds as a timer readout, such as `24:59`; an hour reads `60:00`. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}

/** The nearest slot boundary to a minute. */
export const snap = (minute: number) => Math.round(minute / SLOT) * SLOT

/** Keeps a value inside a range. */
export const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high)

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", options)
  return (date: Date | number) => format.format(date)
}

/** The weekday of a date, such as `Thursday`. */
export const weekday = formatter({ weekday: "long" })

/** The weekday of a date in three letters, such as `Thu`. */
export const shortWeekday = formatter({ weekday: "short" })

/** The day and month of a date, such as `24 December`. */
export const dayAndMonth = formatter({ day: "numeric", month: "long" })

/** The month and year of a date, such as `December 2026`. */
export const monthAndYear = formatter({ month: "long", year: "numeric" })

/** The day and month of a date in short, such as `24 Dec`. */
export const shortDate = formatter({ day: "numeric", month: "short" })
