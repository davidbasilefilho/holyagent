const two = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as a clock reading, such as 09:45. Midnight at the end reads 24:00. */
export const clock = (minutes: number) => {
  const whole = Math.floor(minutes)
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}

/** A span of a task, such as 10:00–11:30. */
export const span = (start: number, minutes: number) => `${clock(start)}–${clock(start + minutes)}`

/** The same span in words, for labels that are read out. */
export const spokenSpan = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length in minutes, such as 1 h 30 min. */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** The same length in full words, for labels that are read out. */
export const spokenLength = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  const parts = [
    ...(hours > 0 ? [`${hours} ${hours === 1 ? "hour" : "hours"}`] : []),
    ...(rest > 0 || hours === 0 ? [`${rest} ${rest === 1 ? "minute" : "minutes"}`] : []),
  ]
  return parts.join(" ")
}

/** A length as hours and minutes on a clock, such as 1:30, for tables. */
export const compact = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${two(whole % 60)}`
}

/** Seconds left on the timer, such as 53:59 or 1:12:30 past an hour. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const rest = two(whole % 60)
  return hours > 0 ? `${hours}:${two(minutes)}:${rest}` : `${two(minutes)}:${rest}`
}

export const share = (part: number, whole: number) =>
  whole <= 0 ? 0 : Math.min(1, Math.max(0, part / whole))

export const percent = (part: number, whole: number) => Math.round(share(part, whole) * 100)
