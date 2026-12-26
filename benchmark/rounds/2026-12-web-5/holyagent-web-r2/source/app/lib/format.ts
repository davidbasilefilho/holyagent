/** Times and lengths as text. */

const pad = (value: number) => String(value).padStart(2, "0")

/** Minutes since midnight as `09:30`. */
export const clock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

/** Seconds since midnight as `09:30`. */
export const clockOfSeconds = (seconds: number) => clock(Math.floor(seconds / 60))

/** `09:30 to 11:00` */
export const span = (start: number, duration: number) =>
  `${clock(start)} to ${clock(start + duration)}`

/** Seconds as `54:00`, with the minutes running past sixty. */
export const countdown = (seconds: number) =>
  `${pad(Math.floor(seconds / 60))}:${pad(Math.floor(seconds % 60))}`

/** Minutes as `1 h 30`, `45 min` or `2 h`, held together so a line never breaks inside. */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest}\u00a0min`
  return rest === 0 ? `${hours}\u00a0h` : `${hours}\u00a0h\u00a0${pad(rest)}`
}

export const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.min(100, Math.round((part / whole) * 100))
