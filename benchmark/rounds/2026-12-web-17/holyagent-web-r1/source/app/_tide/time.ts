/** The planned day, in minutes after midnight, and the grid tasks snap to. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const STEP = 15
export const DAY_LENGTH = DAY_END - DAY_START

/** The full hours of the day, from its first to its last. */
export const HOURS = Array.from({ length: DAY_LENGTH / 60 }, (_, index) => DAY_START / 60 + index)

const two = (value: number) => String(value).padStart(2, "0")

/** 570 as "09:30". */
export const clock = (minutes: number) => {
  const whole = Math.floor(minutes)
  return `${two(Math.floor(whole / 60) % 24)}:${two(whole % 60)}`
}

/** A planned span, "09:00 to 10:30". */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** 90 as "1 h 30 min". */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as "54:07", with the minutes running past sixty. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}

/** Minutes after local midnight of a moment, with its seconds as a fraction. */
export const minuteOfDay = (now: number) => {
  const date = new Date(now)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

const part = (now: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", options).format(now)

export const weekdayName = (now: number) => part(now, { weekday: "long" })
export const dayNumber = (now: number) => String(new Date(now).getDate())
export const monthName = (now: number) => part(now, { month: "long" })
export const yearNumber = (now: number) => String(new Date(now).getFullYear())

/** The dates of last week's Monday to Sunday, as moments. */
export const lastWeek = (now: number) => {
  const today = new Date(now)
  const sinceMonday = (today.getDay() + 6) % 7
  return Array.from({ length: 7 }, (_, index) =>
    new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - sinceMonday - 7 + index,
      12,
    ).getTime(),
  )
}

/** Last week as "14 to 20 December". */
export const lastWeekLabel = (now: number) => {
  const days = lastWeek(now)
  const first = days[0] ?? now
  const last = days[6] ?? now
  return monthName(first) === monthName(last)
    ? `${dayNumber(first)} to ${dayNumber(last)} ${monthName(last)}`
    : `${dayNumber(first)} ${monthName(first)} to ${dayNumber(last)} ${monthName(last)}`
}
