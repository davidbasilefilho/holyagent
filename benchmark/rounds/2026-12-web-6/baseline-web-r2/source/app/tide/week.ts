import { useSyncExternalStore } from "react"

import { CATEGORIES, type Category, type PastTask, pastTasksOf } from "./data"
import { type CalendarDay, calendarDay } from "./time"

/** The day the exported HTML is written for, until the browser knows its own. */
const BUILD_DAY = "2026-12-22"

const localDay = () => {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

const subscribe = (onChange: () => void) => {
  const id = setInterval(onChange, 60_000)
  return () => clearInterval(id)
}

/** Today as `2026-12-22`, in the reader's own time zone. */
export const useToday = () => useSyncExternalStore(subscribe, localDay, () => BUILD_DAY)

export interface ReviewDay {
  readonly date: CalendarDay
  readonly tasks: ReadonlyArray<PastTask>
  /** Minutes planned, minutes focused, and tasks finished. */
  readonly planned: number
  readonly focused: number
  readonly done: number
}

export interface Review {
  /** The seven days before today, oldest first. */
  readonly days: ReadonlyArray<ReviewDay>
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly tasks: number
  readonly best: ReviewDay
  /** Minutes of focus in each category, most first. */
  readonly categories: ReadonlyArray<{
    readonly id: Category
    readonly name: string
    readonly focused: number
  }>
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

/** The past week as seen from `today`. */
export const reviewOf = (today: string): Review => {
  const days = [-7, -6, -5, -4, -3, -2, -1].map((offset): ReviewDay => {
    const date = calendarDay(today, offset)
    const tasks = pastTasksOf(date.weekdayIndex)
    return {
      date,
      tasks,
      planned: sum(tasks.map((task) => task.planned)),
      focused: sum(tasks.map((task) => task.focused)),
      done: tasks.filter((task) => task.done).length,
    }
  })
  const all = days.flatMap((day) => day.tasks)
  return {
    days,
    planned: sum(days.map((day) => day.planned)),
    focused: sum(days.map((day) => day.focused)),
    done: sum(days.map((day) => day.done)),
    tasks: all.length,
    best: days.reduce((best, day) => (day.focused > best.focused ? day : best)),
    categories: CATEGORIES.map(({ id, name }) => ({
      id,
      name,
      focused: sum(all.filter((task) => task.category === id).map((task) => task.focused)),
    })).toSorted((a, b) => b.focused - a.focused),
  }
}

export const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100)
