"use client"

import { useSyncExternalStore } from "react"

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const

export interface DateParts {
  readonly weekday: string
  readonly day: number
  readonly month: string
  readonly year: number
}

const partsOf = (date: Date): DateParts => ({
  weekday: WEEKDAYS[date.getDay()] ?? "",
  day: date.getDate(),
  month: MONTHS[date.getMonth()] ?? "",
  year: date.getFullYear(),
})

const localDay = () => {
  const now = new Date()
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`
}

const subscribe = (onChange: () => void) => {
  const timer = window.setInterval(onChange, 60_000)
  return () => window.clearInterval(timer)
}

/**
 * Today and the seven days of last week, Monday first. The page is built ahead of time, so the
 * first render uses the day it was built (`builtOn`, `2026-1-31`) and the browser's own day follows.
 */
export const useToday = (builtOn: string) => {
  const key = useSyncExternalStore(subscribe, localDay, () => builtOn)
  const [year = 2026, month = 1, day = 1] = key.split("-").map(Number)
  const today = new Date(year, month - 1, day)
  const sinceMonday = (today.getDay() + 6) % 7
  const lastWeek = Array.from({ length: 7 }, (_, index) =>
    partsOf(new Date(year, month - 1, day - sinceMonday - 7 + index)),
  )
  const [first, last] = [lastWeek[0], lastWeek[6]]
  const span =
    first === undefined || last === undefined
      ? ""
      : first.month === last.month
        ? `${first.day} to ${last.day} ${last.month}`
        : `${first.day} ${first.month} to ${last.day} ${last.month}`
  return { today: partsOf(today), lastWeek, lastWeekSpan: span }
}
