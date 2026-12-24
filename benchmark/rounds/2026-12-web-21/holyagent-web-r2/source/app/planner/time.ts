/** The planning step: every start and length is a multiple of it, in minutes. */
export const QUARTER = 15

/** The end of the planning day: midnight, in minutes. */
export const DAY_END = 24 * 60

/** The planning day starts at six, unless the app is open in the small hours. */
export const EARLY = 6 * 60

/** The minute of the day of a moment, with its seconds as a fraction. */
export const minutesOf = (date: Date) =>
  date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60

export const snap = (minutes: number) => Math.round(minutes / QUARTER) * QUARTER

const pad = (value: number) => String(value).padStart(2, "0")

/** A minute of the day as `14:30`. */
export const formatTime = (minutes: number) => {
  const whole = Math.floor(minutes)
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** A span of the day as `14:30–15:15`. */
export const formatSpan = (start: number, duration: number) =>
  `${formatTime(start)}–${formatTime(start + duration)}`

/** A length as `45 min`, `2 h` or `1 h 30 min`. */
export const formatDuration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A length as `4:30`, for tables and totals. */
export const formatHours = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${pad(whole % 60)}`
}

/** A countdown in minutes and seconds, `38:12`. */
export const formatClock = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

const names = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", options)
  return (date: Date) => format.format(date)
}

export const weekday = names({ weekday: "long" })
export const shortWeekday = names({ weekday: "short" })
export const month = names({ month: "long" })
export const shortMonth = names({ month: "short" })
