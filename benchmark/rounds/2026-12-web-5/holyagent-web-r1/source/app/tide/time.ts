import { DAY_END, DAY_START, STEP } from "./data"

const two = (value: number) => String(value).padStart(2, "0")

/** A minute of the day as a clock reads it: 630 is 10:30. Midnight at the end of the day is 24:00. */
export const clock = (minute: number) => {
  const whole = Math.floor(minute)
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}

/** A slot of the day, read out as "10:30 to 11:30". */
export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length of time in words: 75 is "1 h 15 min", with spaces that never break over a line. */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest}\u00a0min`
  return rest === 0 ? `${hours}\u00a0h` : `${hours}\u00a0h\u00a0${rest}\u00a0min`
}

/** A length of time as short as it gets for a tight table: 75 is "1h15". */
export const brief = (minutes: number) =>
  `${Math.floor(Math.round(minutes) / 60)}h${two(Math.round(minutes) % 60)}`

/** A countdown in minutes and seconds. Time past the plan counts up behind a plus sign. */
export const countdown = (minutes: number) => {
  const seconds = Math.ceil(Math.abs(minutes) * 60 - 0.001)
  const over = minutes < 0 && seconds > 0
  return `${over ? "+" : ""}${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`
}

/** The nearest quarter hour a task of `minutes` can start at without leaving the day. */
export const snap = (minute: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(minute / STEP) * STEP))
