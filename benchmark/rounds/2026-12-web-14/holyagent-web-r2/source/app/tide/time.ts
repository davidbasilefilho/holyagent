const two = (value: number) => String(value).padStart(2, "0")

/** Minutes from midnight as a time of day: 570 is "9:30". */
export const clock = (minutes: number) => {
  const whole = Math.floor(minutes)
  return `${Math.floor(whole / 60) % 24}:${two(whole % 60)}`
}

/** A length in words: 90 is "1 h 30 min". */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A length as hours and minutes: 90 is "1:30". */
export const hours = (minutes: number) => {
  const whole = Math.floor(minutes)
  return `${Math.floor(whole / 60)}:${two(whole % 60)}`
}

/** The stretch of the day a task takes: "9:15 to 10:45". */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** Seconds as a running timer: "38:00", "1:12:05". The sign is left to the caller. */
export const timer = (seconds: number) => {
  const whole = Math.floor(Math.abs(seconds))
  const hours = Math.floor(whole / 3600)
  const rest = `${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`
  return hours === 0 ? rest : `${hours}:${rest}`
}

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long" })
const WEEKDAY_SHORT = new Intl.DateTimeFormat("en-GB", { weekday: "short" })
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long" })
const MONTH_SHORT = new Intl.DateTimeFormat("en-GB", { month: "short" })

export const weekday = (date: Date) => WEEKDAY.format(date)
export const weekdayShort = (date: Date) => WEEKDAY_SHORT.format(date)
export const month = (date: Date) => MONTH.format(date)
export const monthShort = (date: Date) => MONTH_SHORT.format(date)
