const two = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as a clock time: 555 is "09:15". */
export const clock = (minutes: number) =>
  `${two(Math.floor(minutes / 60))}:${two(Math.floor(minutes % 60))}`

/** Two clock times: "09:15–10:45". */
export const span = (start: number, minutes: number) => `${clock(start)}–${clock(start + minutes)}`

/** The same two times for a sentence read aloud: "09:15 to 10:45". */
export const spokenSpan = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** A length of time: "45 min", "1 h", "1 h 30 min". */
export const duration = (minutes: number) => {
  const whole = Math.floor(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as a timer shows them: "49:36", or "1:12:05" from an hour up. */
export const countdown = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const tail = `${two(minutes)}:${two(whole % 60)}`
  return hours > 0 ? `${hours}:${tail}` : tail
}

/** A length of time in a column of figures: 285 is "4:45". */
export const figure = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${two(Math.floor(minutes % 60))}`
