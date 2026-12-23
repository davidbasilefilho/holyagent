/** Every time in Tide is a number of minutes since midnight, and every length a number of minutes. */

/** The first minute the day shows, 06:00. */
export const DAY_START = 6 * 60

/** The minute after the last one the day shows, midnight. */
export const DAY_END = 24 * 60

/** The grid tasks snap to: a quarter of an hour. */
export const SLOT = 15

/** The longest a task may be, four hours. */
export const LONGEST = 240

/** The full hours of the day, from the first to the last that starts in it. */
export const HOURS: ReadonlyArray<number> = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START / 60 + index,
)

const pad = (value: number) => String(value).padStart(2, "0")

/** `09:05`, the clock time of a minute of the day. */
export const clock = (minute: number) => {
  const whole = Math.floor(minute + 1e-6)
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** `09:05–10:00`, when something that starts at `start` and takes `minutes` happens. */
export const span = (start: number, minutes: number) => `${clock(start)}–${clock(start + minutes)}`

/** `09:05 to 10:00`, the same span written to be read out loud. */
export const spokenSpan = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** `45 min`, `1 h` or `1 h 30`, a length in few characters. Only full minutes count. */
export const duration = (minutes: number) => {
  const whole = Math.floor(minutes + 1e-6)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${pad(rest)}`
}

/** `1 hour 30 minutes`, a length written to be read out loud. */
export const spokenDuration = (minutes: number) => {
  const whole = Math.floor(minutes + 1e-6)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  const parts = [
    ...(hours === 0 ? [] : [`${hours} ${hours === 1 ? "hour" : "hours"}`]),
    ...(rest === 0 && hours > 0 ? [] : [`${rest} ${rest === 1 ? "minute" : "minutes"}`]),
  ]
  return parts.join(" ")
}

/** `45:18`, the minutes and seconds left on a timer. */
export const countdown = (minutes: number) => {
  const seconds = Math.max(0, Math.ceil(minutes * 60 - 1e-6))
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`
}

/** The nearest quarter hour at which a task of `minutes` still fits in the day. */
export const snap = (minute: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(minute / SLOT) * SLOT))

/** How far into the day a minute is, from 0 to 1. */
export const dayShare = (minute: number) => (minute - DAY_START) / (DAY_END - DAY_START)

/** `value / total` between 0 and 1, and 0 when there is no total. */
export const share = (value: number, total: number) =>
  total <= 0 ? 0 : Math.min(1, Math.max(0, value / total))

/** `38%`. */
export const percent = (value: number, total: number) => `${Math.round(share(value, total) * 100)}%`
