const two = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as a clock time: 615 is "10:15". */
export const clock = (minutes: number) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`

/** A start and a length as a range: "10:15–11:45". */
export const span = (start: number, duration: number) =>
  `${clock(start)}–${clock(start + duration)}`

/** A length of time in words: "45 min", "1 h" or "1 h 30 min". */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A length of time as figures: 105 is "1:45". */
export const figures = (minutes: number) =>
  `${Math.floor(Math.round(minutes) / 60)}:${two(Math.round(minutes) % 60)}`

/** Seconds as a countdown in minutes and seconds: "71:58". */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds))
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}
