import { useSyncExternalStore } from "react"

/** The step of the plan: tasks start on a quarter of an hour and last whole quarters. */
export const STEP = 15
export const DAY_END = 24 * 60

const SECOND = 1000
const MINUTE = 60 * SECOND

const pad = (value: number) => String(value).padStart(2, "0")

export const readClock = () => Date.now()

export const dayStart = (now: number) => {
  const date = new Date(now)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** The minute of the day at `now`, with the seconds as a fraction. */
export const minuteOfDay = (now: number) => (now - dayStart(now)) / MINUTE

/** 870 as `14:30`. */
export const clock = (minute: number) =>
  `${pad(Math.floor(minute / 60))}:${pad(Math.floor(minute % 60))}`

export const span = (start: number, minutes: number) =>
  `${clock(start)} to ${clock(start + minutes)}`

/** 90 as `1 h 30 min`. */
export const duration = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** 1 as `1 slot`, for the quarters of an hour a plan is made of. */
export const quarterCount = (count: number) => `${count} ${count === 1 ? "slot" : "slots"}`

/** 90 as `1:30`, for columns of figures. */
export const hoursMinutes = (minutes: number) => {
  const whole = Math.round(minutes)
  return `${Math.floor(whole / 60)}:${pad(whole % 60)}`
}

/** What is left as `44:59`, counting on as `+0:12` once the time is up. */
export const countdown = (remainingMs: number) => {
  const over = remainingMs < 0
  const seconds = over ? Math.floor(-remainingMs / SECOND) : Math.ceil(remainingMs / SECOND)
  if (over && seconds === 0) return "00:00"
  return `${over ? "+" : ""}${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`
}

const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | undefined

const tick = () => {
  for (const listener of listeners) listener()
  timer = setTimeout(tick, SECOND - (Date.now() % SECOND) + 5)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  if (listeners.size === 1) timer = setTimeout(tick, SECOND - (Date.now() % SECOND) + 5)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) clearTimeout(timer)
  }
}

const floorTo = (unit: number) => () => Math.floor(Date.now() / unit) * unit
const secondNow = floorTo(SECOND)
const minuteNow = floorTo(MINUTE)

/** The time, renewed every second. */
export const useSecond = () => useSyncExternalStore(subscribe, secondNow, secondNow)

/** The time, renewed every minute. */
export const useMinute = () => useSyncExternalStore(subscribe, minuteNow, minuteNow)

const never = () => () => undefined

/** False in the exported page and true in the browser, where the clock can be read. */
export const useInBrowser = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  )

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-GB", options)
  return (date: Date | number) => formatter.format(date)
}

export const weekday = format({ weekday: "long" })
export const weekdayShort = format({ weekday: "short" })
export const dayNumber = format({ day: "numeric" })
export const month = format({ month: "long" })
export const monthShort = format({ month: "short" })
export const monthYear = format({ month: "long", year: "numeric" })
export const dayMonth = format({ day: "numeric", month: "long" })
