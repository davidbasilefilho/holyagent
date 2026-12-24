import { dayStart, minuteOfDay } from "./time"

// The example content every vision shows: today's tasks, the waiting ones and the past week.

export type CategoryId = "deep" | "people" | "admin" | "health" | "learning"

export interface Category {
  readonly id: CategoryId
  readonly name: string
}

export const CATEGORIES: ReadonlyArray<Category> = [
  { id: "deep", name: "Deep work" },
  { id: "people", name: "People" },
  { id: "admin", name: "Admin" },
  { id: "health", name: "Health" },
  { id: "learning", name: "Learning" },
]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

/** A task of today. `start` is a minute of the day, or null while the task waits for a time. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
  readonly done: boolean
  readonly focusedMs: number
}

/** A stretch of time that was really spent on a task, in epoch milliseconds. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

type Example = readonly [title: string, category: CategoryId, minutes: number, start: number | null]

const TODAY: ReadonlyArray<Example> = [
  ["Run along the canal", "health", 45, 7 * 60],
  ["Plan the day and clear mail", "admin", 30, 8 * 60 + 15],
  ["Draft the pricing proposal", "deep", 90, 9 * 60],
  ["Catch up with Priya and Tom", "people", 30, 11 * 60],
  ["Call the dentist", "admin", 15, 11 * 60 + 45],
  ["Review the onboarding prototype", "deep", 60, 13 * 60],
  ["Read Thinking in Systems, chapter 4", "learning", 45, 14 * 60 + 30],
  ["Write the release notes", "deep", 60, 16 * 60],
  ["Buy vegetables for tonight", "admin", 30, 17 * 60 + 45],
  ["Cook dinner with Sam", "people", 60, 19 * 60],
  ["Practise Spanish", "learning", 30, 21 * 60],
  ["Fix the login redirect", "deep", 45, null],
  ["Book the train to Porto", "admin", 30, null],
  ["Sketch the settings page", "deep", 90, null],
  ["Reply to Ines about the lease", "people", 30, null],
  ["Water the plants", "admin", 15, null],
]

const MINUTE = 60_000

/** The task that was skipped today, so an unfinished past task is there to be seen. */
const SKIPPED = "Call the dentist"

/**
 * Today's tasks as they would stand at `now`: what has passed is done, bar one, and the task under
 * way has had some of its time focused already.
 */
export const exampleDay = (now: number) => {
  const midnight = dayStart(now)
  const minute = minuteOfDay(now)
  const sessions: Array<Session> = []
  const tasks = TODAY.map(([title, category, minutes, start], index): Task => {
    const id = `task-${index + 1}`
    const base = { id, title, category, minutes, start }
    if (start === null || start >= minute || title === SKIPPED)
      return { ...base, done: false, focusedMs: 0 }
    const over = start + minutes <= minute
    const focused = Math.floor(over ? minutes - (index % 3) * 4 : (minute - start) * 0.7)
    const from = midnight + start * MINUTE
    if (focused > 0) sessions.push({ taskId: id, from, to: from + focused * MINUTE })
    return { ...base, done: over, focusedMs: focused * MINUTE }
  })
  return { tasks, sessions }
}

/** A task as the weekly review shows it. */
export interface ReviewTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number | null
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

export interface ReviewDay {
  readonly date: Date
  readonly isToday: boolean
  readonly tasks: ReadonlyArray<ReviewTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

type Past = readonly [
  title: string,
  category: CategoryId,
  hour: number,
  minutes: number,
  focused: number,
  done: 0 | 1,
]

/** One example day for each weekday, Sunday first, so the past week always has the right names. */
const WEEKDAYS: ReadonlyArray<ReadonlyArray<Past>> = [
  [
    ["Long run by the river", "health", 9, 75, 70, 1],
    ["Read two essays", "learning", 11, 45, 35, 1],
    ["Lunch with the neighbours", "people", 13, 90, 80, 1],
    ["Plan the week", "admin", 18, 30, 15, 0],
  ],
  [
    ["Plan the sprint", "people", 9, 45, 45, 1],
    ["Build the import screen", "deep", 10, 120, 105, 1],
    ["Review pull requests", "deep", 13.5, 60, 50, 1],
    ["Pay the invoices", "admin", 15, 30, 25, 1],
    ["Yoga class", "health", 18, 60, 60, 1],
    ["Practise Spanish", "learning", 20, 30, 0, 0],
  ],
  [
    ["Swim before work", "health", 7, 45, 40, 1],
    ["Write the research plan", "deep", 9, 120, 120, 1],
    ["Interview two customers", "people", 11.5, 60, 60, 1],
    ["Turn interviews into notes", "deep", 14, 90, 75, 1],
    ["Sort the inbox", "admin", 16, 30, 20, 1],
    ["Practise Spanish", "learning", 20, 30, 30, 1],
  ],
  [
    ["Fix the flaky tests", "deep", 9, 90, 45, 0],
    ["Lunch with Ines", "people", 12, 60, 60, 1],
    ["Design review", "people", 14, 45, 45, 1],
    ["Renew the insurance", "admin", 15.5, 45, 20, 0],
    ["Stretch and walk", "health", 18, 30, 25, 1],
  ],
  [
    ["Outline the talk", "deep", 8.5, 90, 85, 1],
    ["Pair with Tom on search", "people", 10.5, 75, 75, 1],
    ["Build the talk demo", "deep", 13, 120, 90, 1],
    ["Submit expenses", "admin", 15.5, 15, 15, 1],
    ["Read Thinking in Systems", "learning", 20, 45, 40, 1],
  ],
  [
    ["Finish the talk slides", "deep", 9, 120, 110, 1],
    ["Weekly call with the team", "people", 11.5, 30, 30, 1],
    ["Ship the import screen", "deep", 13, 90, 60, 1],
    ["Tidy the shared folders", "admin", 15, 45, 0, 0],
    ["Climbing with Sam", "health", 18, 90, 90, 1],
  ],
  [
    ["Market and groceries", "admin", 9.5, 60, 55, 1],
    ["Repair the bike", "health", 11, 60, 30, 0],
    ["Call home", "people", 15, 30, 30, 1],
    ["Watch the typography lecture", "learning", 17, 60, 50, 1],
  ],
]

const review = (date: Date, isToday: boolean, tasks: ReadonlyArray<ReviewTask>): ReviewDay => ({
  date,
  isToday,
  tasks,
  planned: tasks.reduce((sum, task) => sum + task.minutes, 0),
  focused: Math.round(tasks.reduce((sum, task) => sum + task.focused, 0)),
  done: tasks.filter((task) => task.done).length,
})

/** The past seven days, oldest first, ending with today as it stands. */
export const pastWeek = (now: number, today: ReadonlyArray<Task>): ReadonlyArray<ReviewDay> =>
  Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now)
    date.setHours(12, 0, 0, 0)
    date.setDate(date.getDate() - 6 + index)
    if (index === 6)
      return review(
        date,
        true,
        today
          .filter((task) => task.start !== null || task.done)
          .toSorted((one, other) => (one.start ?? 1440) - (other.start ?? 1440))
          .map((task) => ({ ...task, focused: task.focusedMs / MINUTE })),
      )
    return review(
      date,
      false,
      (WEEKDAYS[date.getDay()] ?? []).map(([title, category, hour, minutes, focused, done]) => ({
        title,
        category,
        start: hour * 60,
        minutes,
        focused,
        done: done === 1,
      })),
    )
  })

/** The totals of the week, and the focused minutes of each category, largest first. */
export const weekTotals = (days: ReadonlyArray<ReviewDay>) => {
  const tasks = days.flatMap((day) => day.tasks)
  return {
    planned: days.reduce((sum, day) => sum + day.planned, 0),
    focused: days.reduce((sum, day) => sum + day.focused, 0),
    done: days.reduce((sum, day) => sum + day.done, 0),
    tasks: tasks.length,
    categories: CATEGORIES.map((category) => ({
      ...category,
      focused: Math.round(
        tasks
          .filter((task) => task.category === category.id)
          .reduce((sum, task) => sum + task.focused, 0),
      ),
    })).toSorted((one, other) => other.focused - one.focused),
  }
}
