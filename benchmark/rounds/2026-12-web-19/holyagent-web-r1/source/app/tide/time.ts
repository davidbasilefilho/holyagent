"use client"

import { useSyncExternalStore } from "react"

const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | undefined

/** One timer for the page, on the beat of the clock's own seconds. */
const beat = () => {
  timer = setTimeout(
    () => {
      for (const listener of listeners) listener()
      if (listeners.size > 0) beat()
      else timer = undefined
    },
    1000 - (Date.now() % 1000) + 2,
  )
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  if (timer === undefined) beat()
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    clearTimeout(timer)
    timer = undefined
  }
}

const second = () => Math.floor(Date.now() / 1000) * 1000
const never = () => 0
const nothing = () => () => undefined

/** The time in milliseconds, new every second. */
export const useNow = () => useSyncExternalStore(subscribe, second, never)

/** Minutes since midnight at a moment. */
export const minuteOfDay = (at: number) => {
  const date = new Date(at)
  return date.getHours() * 60 + date.getMinutes()
}

/** Minutes since midnight now, new every minute. */
export const useMinute = () => useSyncExternalStore(subscribe, () => minuteOfDay(Date.now()), never)

/** The start of today in milliseconds, new at midnight. */
export const useToday = () =>
  useSyncExternalStore(subscribe, () => new Date().setHours(0, 0, 0, 0), never)

/**
 * Whether the page runs in the browser yet. The export is built ahead of the visit, so nothing that
 * depends on the clock may be in it.
 */
export const useReady = () =>
  useSyncExternalStore(
    nothing,
    () => true,
    () => false,
  )

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-GB", options)
  return (at: number) => formatter.format(at)
}

export const weekday = format({ weekday: "long" })
export const shortWeekday = format({ weekday: "short" })
export const dayNumber = format({ day: "numeric" })
export const monthName = format({ month: "long" })
export const shortMonth = format({ month: "short" })
export const yearNumber = format({ year: "numeric" })
export const isoDate = (at: number) => {
  const date = new Date(at)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-")
}

/** The dates of last week's Monday to Sunday, in milliseconds. */
export const lastWeekOf = (today: number): ReadonlyArray<number> => {
  const date = new Date(today)
  const sinceMonday = (date.getDay() + 6) % 7
  return Array.from({ length: 7 }, (_, index) =>
    new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() - sinceMonday - 7 + index,
    ).getTime(),
  )
}

/** Last week as a range of dates, such as 14–20 December. */
export const lastWeekRange = (today: number) => {
  const days = lastWeekOf(today)
  const first = days[0] ?? today
  const last = days[6] ?? today
  return monthName(first) === monthName(last)
    ? `${dayNumber(first)}\u2013${dayNumber(last)} ${monthName(last)}`
    : `${dayNumber(first)} ${monthName(first)} \u2013 ${dayNumber(last)} ${monthName(last)}`
}

const viewListeners = new Set<() => void>()

const subscribeView = (listener: () => void) => {
  viewListeners.add(listener)
  window.addEventListener("popstate", listener)
  return () => {
    viewListeners.delete(listener)
    window.removeEventListener("popstate", listener)
  }
}

/** The view that is open, kept in the address so that a reload or a shared link opens it again. */
export const useView = <View extends string>(views: readonly [View, ...ReadonlyArray<View>]) => {
  const raw = useSyncExternalStore(
    subscribeView,
    () => new URLSearchParams(window.location.search).get("view"),
    () => null,
  )
  const view = views.find((name) => name === raw) ?? views[0]
  const setView = (next: View) => {
    if (next === view) return
    const address = next === views[0] ? window.location.pathname : `?view=${next}`
    window.history.pushState(null, "", address)
    for (const listener of viewListeners) listener()
  }
  return [view, setView] as const
}
