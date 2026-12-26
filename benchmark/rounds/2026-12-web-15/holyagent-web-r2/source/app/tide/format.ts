const two = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as a time of day: 615 is "10:15". */
export const clockTime = (minutes: number) => {
  const whole = Math.floor(minutes)
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}

/** A start and a length as a span: "10:15 to 11:45". */
export const spanOf = (start: number, minutes: number) =>
  `${clockTime(start)} to ${clockTime(start + minutes)}`

/** A length in minutes in words: "45 min", "1 h", "1 h 30 min". */
export const duration = (minutes: number) => {
  const whole = Math.floor(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as a running timer: "9:05", "1:21:00". */
export const timer = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const rest = two(whole % 60)
  return hours === 0 ? `${minutes}:${rest}` : `${hours}:${two(minutes)}:${rest}`
}

/** Joins the class names that are set. */
export const cx = (...names: ReadonlyArray<string | false | null | undefined>) =>
  names.filter(Boolean).join(" ")
