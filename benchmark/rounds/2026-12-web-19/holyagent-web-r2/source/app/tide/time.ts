import { useSyncExternalStore } from "react"

const pad = (value: number) => String(value).padStart(2, "0")

/** Minutes after midnight as `14:05`; the end of the day reads `24:00`. */
export const clock = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(Math.floor(minutes % 60))}`

/** A task's place in the day, `14:05 – 14:50`. */
export const span = (start: number, duration: number) =>
  `${clock(start)} – ${clock(start + duration)}`

/** A length in minutes in words, `1 h 30 min`. */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  return hours === 0 ? `${rest} min` : rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** A length in minutes as hours and minutes, `4:45`, for a column of figures. */
export const hours = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${pad(whole % 60)}`
}

/** Seconds as a timer shows them, `64:09`: whole minutes, then seconds. */
export const countdown = (seconds: number) => {
  const whole = Math.ceil(seconds)
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

export const weekday = (date: Date, width: "long" | "short" = "long") =>
  date.toLocaleDateString("en-GB", { weekday: width })

export const month = (date: Date, width: "long" | "short" = "long") =>
  date.toLocaleDateString("en-GB", { month: width })

/** `Thursday 24 December`, as a day is read out. */
export const fullDate = (date: Date) => `${weekday(date)} ${date.getDate()} ${month(date)}`

const REFRESH_MS = 5000

const subscribe = (changed: () => void) => {
  const timer = setInterval(changed, REFRESH_MS)
  return () => clearInterval(timer)
}

const read = () => Math.floor(Date.now() / REFRESH_MS) * REFRESH_MS

/**
 * The present moment from the visitor's own clock, or null while the page is built and hydrated: a
 * time worked out at build time would be wrong the next day.
 */
export const useNow = (): Date | null => {
  const time = useSyncExternalStore(subscribe, read, () => null)
  return time === null ? null : new Date(time)
}

/** Minutes after midnight. */
export const minutesOf = (date: Date) =>
  date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
