import { PAST_DAYS, type PastTask, TODAY } from "./data"
import { agenda, CATEGORIES, type Category, type Task } from "./model"

/** One day of the weekly review. */
export interface WeekDay {
  readonly weekday: string
  /** The weekday, or Today for the day that is still going. */
  readonly name: string
  readonly short: string
  readonly day: number
  readonly tasks: ReadonlyArray<PastTask>
  /** Minutes planned and focused. */
  readonly planned: number
  readonly focused: number
  readonly done: number
  /** How much of the plan was focused, from 0 to 1. */
  readonly share: number
  readonly today: boolean
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

const summarize = (
  weekday: string,
  day: number,
  tasks: ReadonlyArray<PastTask>,
  today: boolean,
): WeekDay => {
  const planned = sum(tasks.map((task) => task.minutes))
  const focused = sum(tasks.map((task) => task.focused))
  return {
    weekday,
    name: today ? "Today" : weekday,
    short: weekday.slice(0, 3),
    day,
    tasks,
    planned,
    focused,
    done: tasks.filter((task) => task.done).length,
    share: planned === 0 ? 0 : Math.min(1, focused / planned),
    today,
  }
}

/** The last seven days, ending with today as it stands, and what they add up to. */
export const reviewWeek = (tasks: ReadonlyArray<Task>) => {
  const days = [
    ...PAST_DAYS.map((day) => summarize(day.weekday, day.day, day.tasks, false)),
    summarize(
      TODAY.weekday,
      TODAY.day,
      agenda(tasks).map((task) => ({ ...task, focused: task.focused / 60 })),
      true,
    ),
  ]
  const all = days.flatMap((day) => day.tasks)
  const categories = CATEGORIES.map((category: Category) => ({
    category,
    focused: sum(all.filter((task) => task.category === category).map((task) => task.focused)),
  })).toSorted((a, b) => b.focused - a.focused)
  const best = days.reduce((top, day) => (day.focused > top.focused ? day : top))
  return {
    days,
    categories,
    best,
    planned: sum(days.map((day) => day.planned)),
    focused: sum(days.map((day) => day.focused)),
    done: sum(days.map((day) => day.done)),
    count: all.length,
  }
}

export type Week = ReturnType<typeof reviewWeek>

/** The span the weekly review covers, in words. */
export const WEEK_SPAN = `${PAST_DAYS[0]?.day ?? ""} to ${TODAY.day} ${TODAY.month}`
