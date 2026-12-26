/** The first minute of the planned day, counted from midnight. */
export const DAY_START = 6 * 60

/** The last minute of the planned day. */
export const DAY_END = 23 * 60

/** Tasks start and end on quarter hours. */
export const STEP = 15

/** The full hours of the planned day, the closing hour left out. */
export const HOURS: ReadonlyArray<number> = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START / 60 + index,
)

const pad = (value: number) => String(value).padStart(2, "0")

/** A time of day, such as `07:45`, from minutes since midnight. */
export const clockText = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(Math.floor(minutes % 60))}`

/** The span a task takes, such as `10:00 to 11:30`. */
export const spanText = (start: number, duration: number) =>
  `${clockText(start)} to ${clockText(start + duration)}`

/** A length of time in words short enough for a label, such as `1 h 30 min`. */
export const lengthText = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A length of time as hours and minutes, such as `1:30`, for columns of figures. */
export const figureText = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${pad(whole % 60)}`
}

/** The timer's reading, such as `67:12`: minutes and seconds. */
export const timerText = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** Keeps `value` between `low` and `high`. */
export const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value))
