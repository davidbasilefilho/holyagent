"use client"

import { useEffect, useState, useSyncExternalStore } from "react"

import { DAY_START } from "./data"

export interface Clock {
  readonly today: Date
  /** Minutes after midnight, or of the example morning when `example` is true. */
  readonly now: number
  /** True at night, when the day of the planner has not begun and an example time stands in. */
  readonly example: boolean
}

/** The time shown between 23:15 and 6:15, so the day on screen has a before and an after. */
const EXAMPLE_NOW = 11 * 60 + 35
const NIGHT_FROM = 23 * 60 + 15

const minuteOf = (date: Date) => date.getHours() * 60 + date.getMinutes()

const never = () => () => undefined

/** False while the page is generated and hydrated, true in the browser from then on. */
export const useInBrowser = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  )

/** The clock of a vision. Call it only in the browser: the page is generated ahead of its visit. */
export const useClock = (): Clock => {
  const [opened] = useState(() => {
    const date = new Date()
    const minute = minuteOf(date)
    const example = minute < DAY_START + 15 || minute >= NIGHT_FROM
    return { date, example, offset: example ? EXAMPLE_NOW - minute : 0 }
  })
  const [now, setNow] = useState(() => minuteOf(opened.date) + opened.offset)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - opened.date.getTime()) / 60_000)
      setNow(Math.min(minuteOf(opened.date) + opened.offset + elapsed, 24 * 60 - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [opened])
  return { today: opened.date, now, example: opened.example }
}
