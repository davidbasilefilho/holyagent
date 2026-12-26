"use client"

import { useSyncExternalStore } from "react"

import { CATEGORY_IDS, type CategoryId, PAST_DAYS, type PastTask, type Task } from "./data"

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

const DAY_MS = 86_400_000

/** A calendar day, with its names ready to print. */
export interface CalendarDay {
  readonly weekday: string
  readonly weekdayIndex: number
  readonly day: number
  readonly month: string
}

const calendarDay = (stamp: number): CalendarDay => {
  const date = new Date(stamp)
  const weekdayIndex = date.getUTCDay()
  return {
    weekday: WEEKDAYS[weekdayIndex] ?? "",
    weekdayIndex,
    day: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()] ?? "",
  }
}

const subscribe = () => () => undefined
const localToday = () => {
  const now = new Date()
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
}
/** The day the static page is written with, until the browser puts its own in. */
const prerenderedToday = () => Date.UTC(2026, 11, 21)

const useTodayStamp = () => useSyncExternalStore(subscribe, localToday, prerenderedToday)

/** Today, as the browser's calendar has it. */
export const useToday = () => calendarDay(useTodayStamp())

/** One day of the weekly review, with its totals in minutes. */
export interface ReviewDay extends CalendarDay {
  readonly key: string
  readonly short: string
  readonly isToday: boolean
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

export interface Review {
  readonly days: ReadonlyArray<ReviewDay>
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly total: number
  readonly best: ReviewDay | undefined
  /** Minutes focused by category, the largest first. */
  readonly categories: ReadonlyArray<{ readonly id: CategoryId; readonly focused: number }>
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

const todaysTasks = (tasks: ReadonlyArray<Task>): ReadonlyArray<PastTask> =>
  tasks
    .flatMap((task) =>
      task.start === null
        ? []
        : [
            {
              title: task.title,
              category: task.category,
              start: task.start,
              duration: task.duration,
              focused: Math.floor(task.focused / 60),
              done: task.done,
            },
          ],
    )
    .toSorted((a, b) => a.start - b.start)

/** The last seven days, today included and live: what is done now counts at once. */
export const useReview = (tasks: ReadonlyArray<Task>): Review => {
  const today = useTodayStamp()
  const days = Array.from({ length: 7 }, (_, index): ReviewDay => {
    const isToday = index === 6
    const day = calendarDay(today - (6 - index) * DAY_MS)
    const list = isToday ? todaysTasks(tasks) : (PAST_DAYS[day.weekdayIndex] ?? [])
    return {
      ...day,
      key: day.weekday,
      short: day.weekday.slice(0, 3),
      isToday,
      tasks: list,
      planned: sum(list.map((task) => task.duration)),
      focused: sum(list.map((task) => task.focused)),
      done: list.filter((task) => task.done).length,
    }
  })
  const all = days.flatMap((day) => day.tasks)
  return {
    days,
    planned: sum(days.map((day) => day.planned)),
    focused: sum(days.map((day) => day.focused)),
    done: sum(days.map((day) => day.done)),
    total: all.length,
    best: days.toSorted((a, b) => b.focused - a.focused)[0],
    categories: CATEGORY_IDS.map((id) => ({
      id,
      focused: sum(all.filter((task) => task.category === id).map((task) => task.focused)),
    })).toSorted((a, b) => b.focused - a.focused),
  }
}
