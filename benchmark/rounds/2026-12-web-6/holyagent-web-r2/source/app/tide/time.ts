const pad = (value: number) => String(value).padStart(2, "0")

/** Minutes from midnight as a clock time: 570 is "09:30". */
export const clockTime = (minutes: number) => {
  const whole = Math.floor(minutes)
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** A start and a length as "09:30 to 10:15". */
export const span = (start: number, duration: number) =>
  `${clockTime(start)} to ${clockTime(start + duration)}`

/** A length in minutes for reading: "45 min", "2 h", "1 h 15 min". */
export const length = (minutes: number) => {
  const whole = Math.floor(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds on a timer: "42:07", and "+03:10" once the planned time is used up. */
export const timerText = (seconds: number) => {
  const whole = Math.abs(Math.round(seconds))
  return `${seconds < 0 ? "+" : ""}${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** Seconds of focus for a sentence: "40 s" under a minute, minutes and hours above. */
export const logged = (seconds: number) =>
  seconds < 60 ? `${Math.round(seconds)} s` : length(seconds / 60)

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", options)
  return (date: Date) => format.format(date)
}

export const weekday = formatter({ weekday: "long" })
export const shortWeekday = formatter({ weekday: "short" })
export const dayOfMonth = formatter({ day: "numeric" })
export const monthName = formatter({ month: "long" })
export const year = formatter({ year: "numeric" })
export const shortDate = formatter({ day: "numeric", month: "short" })

/** The seven dates of the week before the one `today` is in, Monday first. */
export const lastWeek = (today: Date) => {
  const sinceMonday = (today.getDay() + 6) % 7
  return Array.from(
    { length: 7 },
    (_, index) =>
      new Date(today.getFullYear(), today.getMonth(), today.getDate() - sinceMonday - 7 + index),
  )
}

/** Last week's dates as "14 Dec to 20 Dec". */
export const weekRange = (today: Date) => {
  const [first, , , , , , last] = lastWeek(today)
  return first === undefined || last === undefined
    ? ""
    : `${shortDate(first)} to ${shortDate(last)}`
}
