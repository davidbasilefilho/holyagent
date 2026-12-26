import { CATEGORIES, type CategoryId } from "./data"

const two = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as a clock time: 615 is "10:15", and the end of the day is "24:00". */
export const clock = (minute: number) => {
  const whole = Math.floor(minute)
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}

/** From when to when a task runs: "10:15–11:00". */
export const span = (start: number, minutes: number) => `${clock(start)}–${clock(start + minutes)}`

/** The same span in words, for a screen reader. */
export const spokenSpan = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length of time in words: "45 min", "1 h", "1 h 30 min". */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A length of time as hours and minutes for a table: "1:30". */
export const hoursMinutes = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${two(whole % 60)}`
}

/** Seconds as the reading of a timer: "51:22", "1:40:00" from a hundred minutes on. */
export const reading = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(whole / 60)
  if (minutes < 100) return `${two(minutes)}:${two(whole % 60)}`
  return `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(whole % 60)}`
}

/** What a task's timer shows: the time left, or the time over its plan with a plus. */
export const remainingReading = (seconds: number) =>
  seconds >= 0 ? reading(Math.ceil(seconds)) : `+${reading(-seconds)}`

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", options)
  return (date: Date) => format.format(date)
}

export const weekday = formatter({ weekday: "long" })
export const shortWeekday = formatter({ weekday: "short" })
export const month = formatter({ month: "long" })
export const dayAndMonth = formatter({ day: "numeric", month: "long" })
export const shortDate = formatter({ day: "numeric", month: "short" })

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id
