import { type PastTask, pastTasks } from "./data"
import { CATEGORIES, isScheduled, type Task } from "./model"

export interface WeekDay {
  readonly key: string
  readonly date: Date
  readonly isToday: boolean
  /** "Mon" and "Monday", or "Today" for the last day of the week. */
  readonly short: string
  readonly long: string
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
  /** The share of the plan that was focused, from 0 to 1. */
  readonly share: number
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

const dayOf = (date: Date, tasks: ReadonlyArray<PastTask>, isToday: boolean): WeekDay => {
  const planned = sum(tasks.map((task) => task.minutes))
  const focused = sum(tasks.map((task) => task.focused))
  return {
    key: String(date.getDay()),
    date,
    isToday,
    short: date.toLocaleDateString("en-GB", { weekday: "short" }),
    long: date.toLocaleDateString("en-GB", { weekday: "long" }),
    tasks,
    planned,
    focused,
    done: tasks.filter((task) => task.done).length,
    share: planned === 0 ? 0 : Math.min(1, focused / planned),
  }
}

/** The past seven days: six made-up ones and today, which follows the live plan. */
export const weekOf = (now: number, today: ReadonlyArray<Task>) => {
  const base = new Date(now)
  const days = [6, 5, 4, 3, 2, 1].map((ago) => {
    const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() - ago)
    return dayOf(date, pastTasks(date.getDay()), false)
  })
  const live = today
    .filter(isScheduled)
    .map((task) => ({ ...task, focused: Math.floor(task.focused / 60) }))
  days.push(dayOf(new Date(base.getFullYear(), base.getMonth(), base.getDate()), live, true))
  const all = days.flatMap((day) => day.tasks)
  return {
    days,
    planned: sum(days.map((day) => day.planned)),
    focused: sum(days.map((day) => day.focused)),
    done: sum(days.map((day) => day.done)),
    total: all.length,
    categories: CATEGORIES.map((category) => ({
      ...category,
      focused: sum(all.filter((task) => task.category === category.id).map((task) => task.focused)),
    })).toSorted((a, b) => b.focused - a.focused),
  }
}

export type Week = ReturnType<typeof weekOf>
