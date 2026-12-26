import { CATEGORIES, type CategoryId, PAST_DAYS } from "./data"
import type { Tide } from "./use-tide"

export interface ReviewTask {
  readonly key: string
  readonly title: string
  readonly category: CategoryId
  /** Minutes after midnight, or null for a task that was done without an hour of its own. */
  readonly start: number | null
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

export interface ReviewDay {
  readonly key: string
  readonly date: Date
  readonly isToday: boolean
  readonly tasks: ReadonlyArray<ReviewTask>
  readonly planned: number
  readonly focused: number
  /** The share of the day's plan that was focused, from 0 to 1. */
  readonly share: number
  readonly done: number
}

const dayOf = (
  date: Date,
  isToday: boolean,
  tasks: ReadonlyArray<ReviewTask>,
  planned: number,
): ReviewDay => {
  const focused = tasks.reduce((sum, task) => sum + task.focused, 0)
  return {
    key: date.toDateString(),
    date,
    isToday,
    tasks,
    planned,
    focused,
    share: planned === 0 ? 0 : Math.min(1, focused / planned),
    done: tasks.filter((task) => task.done).length,
  }
}

/** The weekly review: the six days before today as they went, and today as it stands. */
export const reviewOf = (tide: Tide) => {
  const days: Array<ReviewDay> = []
  for (let back = 6; back > 0; back -= 1) {
    const date = new Date(tide.today)
    date.setDate(date.getDate() - back)
    const tasks = (PAST_DAYS[date.getDay()] ?? []).map((task) => ({ ...task, key: task.title }))
    const planned = tasks.reduce((sum, task) => sum + task.minutes, 0)
    days.push(dayOf(date, false, tasks, planned))
  }
  const touched = tide.waiting.filter((task) => task.done || tide.focusedOf(task) > 0)
  const today = [...tide.scheduled, ...touched].map((task) => ({
    key: task.id,
    title: task.title,
    category: task.category,
    start: task.start,
    minutes: task.minutes,
    focused: tide.focusedOf(task) / 60,
    done: task.done,
  }))
  days.push(dayOf(tide.today, true, today, tide.plannedToday))

  const sum = (pick: (day: ReviewDay) => number) =>
    days.reduce((total, day) => total + pick(day), 0)
  const all = days.flatMap((day) => day.tasks)
  const best = days.reduce((top, day) => (day.focused > top.focused ? day : top))
  return {
    days,
    planned: sum((day) => day.planned),
    focused: sum((day) => day.focused),
    done: sum((day) => day.done),
    total: all.length,
    best,
    categories: CATEGORIES.map(({ id, name }) => ({
      id,
      name,
      focused: all
        .filter((task) => task.category === id)
        .reduce((total, task) => total + task.focused, 0),
    })).toSorted((a, b) => b.focused - a.focused),
  }
}

export type Review = ReturnType<typeof reviewOf>
