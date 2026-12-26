/** The planner's day, in minutes from midnight: 06:00 to 24:00. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const DAY_LENGTH = DAY_END - DAY_START

/** Tasks start and end on quarter hours. */
export const QUARTER = 15

const two = (value: number) => String(value).padStart(2, "0")

/** Keeps a number between two others. */
export const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high)

/** Rounds minutes to the nearest quarter hour. */
export const snap = (minutes: number) => Math.round(minutes / QUARTER) * QUARTER

/** A time of day, such as `09:15`; midnight at the end of the day is `24:00`. */
export const clock = (minutes: number) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`

/** A span of the day, such as `09:15 to 10:45`. */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length in words short enough for a label, such as `1 h 30 min`. */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A length as hours and minutes, such as `6:45`. */
export const hoursMinutes = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${two(whole % 60)}`
}

/** A countdown, such as `38:20`, or `1:02:05` from an hour up. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const rest = two(whole % 60)
  return hours > 0 ? `${hours}:${two(minutes)}:${rest}` : `${two(minutes)}:${rest}`
}

/** The minutes since midnight of a moment, fractions included. */
export const minuteOf = (time: number) => {
  const date = new Date(time)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

/** The parts of a date a heading needs, in English whatever the browser's language is. */
export const dateParts = (date: Date) => {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", options).format(date)
  return {
    weekday: part({ weekday: "long" }),
    weekdayShort: part({ weekday: "short" }),
    day: date.getDate(),
    month: part({ month: "long" }),
    monthShort: part({ month: "short" }),
    year: date.getFullYear(),
  }
}
