import { shortWeekday } from "./time"

/** The kinds of task. */
export type CategoryId = "deep" | "admin" | "people" | "health" | "home"

/** The kinds of task in the order every list shows them. */
export const CATEGORY_IDS: ReadonlyArray<CategoryId> = ["deep", "admin", "people", "health", "home"]

/** The name of each kind of task. */
export const CATEGORY_NAMES: Readonly<Record<CategoryId, string>> = {
  deep: "Deep work",
  admin: "Admin",
  people: "People",
  health: "Health",
  home: "Home",
}

/** What a person enters about a task. */
export interface TaskDraft {
  readonly title: string
  readonly category: CategoryId
  /** The planned length in minutes, a multiple of a slot. */
  readonly minutes: number
}

/** A task: waiting while `start` is null, else on the timeline at that minute of the day. */
export interface Task extends TaskDraft {
  readonly id: string
  readonly start: number | null
  /** The seconds of focus spent on it so far. */
  readonly focused: number
  readonly done: boolean
}

/** One day of the weekly review. */
export interface ReviewDay {
  readonly key: string
  readonly date: Date
  readonly isToday: boolean
  readonly tasks: ReadonlyArray<Task>
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly total: number
}

type Row = readonly [title: string, category: CategoryId, start: number | null, minutes: number]

const at = (hour: number, minute = 0) => hour * 60 + minute

const TODAY: ReadonlyArray<Row> = [
  ["Morning run", "health", at(7), 45],
  ["Write the grant proposal", "deep", at(8, 45), 90],
  ["Team check-in", "people", at(10, 30), 30],
  ["Sort the receipts", "admin", at(11, 30), 15],
  ["Sketch the exhibition map", "deep", at(13, 30), 75],
  ["Cook with Sam", "home", at(17, 30), 45],
  ["Read for book club", "people", at(20, 30), 45],
]

const WAITING: ReadonlyArray<Row> = [
  ["Draft the workshop outline", "deep", null, 60],
  ["Reply about the lease", "admin", null, 15],
  ["Fix the kitchen tap", "home", null, 45],
  ["Call the dentist", "health", null, 15],
  ["Plan Mia’s birthday", "people", null, 30],
]

/** How many of the passed tasks there are before the last of them is one that was left open. */
const PASSED_BEFORE_OPEN = 3

/**
 * The example tasks as they stand at a minute of the day, so every hour opens on a believable plan:
 * what has passed is done, late in the day with the last one left open partway, and the task of the
 * moment has been focused on for most of the time it has had.
 */
export const exampleTasks = (minute: number): ReadonlyArray<Task> => {
  const passed = TODAY.filter(([, , start, minutes]) => (start ?? 0) + minutes <= minute).length
  const open = passed >= PASSED_BEFORE_OPEN ? passed - 1 : passed
  return [...TODAY, ...WAITING].map(([title, category, start, minutes], index) => {
    const done = index < open
    const elapsed = start === null ? 0 : Math.max(0, Math.min(minute - start, minutes))
    const share = done ? 1 - (index % 3) * 0.12 : (elapsed / minutes) * 0.6
    return {
      id: `task-${index + 1}`,
      title,
      category,
      start,
      minutes,
      done,
      focused: Math.round(minutes * share) * 60,
    }
  })
}

/** A finished day: each task with how many minutes of it were focused, and whether it was done. */
type PastRow = readonly [...Row, focused: number, done: boolean]

/** A plausible day for each weekday, Sunday first, as `Date.getDay` counts them. */
const PAST: ReadonlyArray<ReadonlyArray<PastRow>> = [
  [
    ["Long walk by the canal", "health", at(10), 90, 90, true],
    ["Cook for the week", "home", at(16), 75, 60, true],
    ["Call Grandma", "people", at(18, 30), 30, 30, true],
  ],
  [
    ["Plan the week", "admin", at(8, 30), 30, 30, true],
    ["Draft the grant budget", "deep", at(9, 15), 120, 105, true],
    ["Team check-in", "people", at(11, 30), 30, 30, true],
    ["Exhibition floor plan", "deep", at(13, 30), 90, 45, false],
    ["Evening swim", "health", at(18), 45, 45, true],
  ],
  [
    ["Research the archive", "deep", at(8, 45), 105, 90, true],
    ["Answer the post", "admin", at(11), 45, 30, true],
    ["Lunch with Noor", "people", at(12, 30), 60, 60, true],
    ["Write the wall texts", "deep", at(14), 120, 60, false],
    ["Laundry", "home", at(19), 30, 0, false],
  ],
  [
    ["Morning run", "health", at(7), 45, 45, true],
    ["Write the wall texts", "deep", at(9), 135, 135, true],
    ["Interview prep", "people", at(12), 45, 45, true],
    ["Exhibition floor plan", "deep", at(14), 90, 90, true],
    ["File the invoices", "admin", at(16), 30, 30, true],
    ["Hang the shelf", "home", at(18, 30), 45, 30, true],
  ],
  [
    ["Edit the catalogue", "deep", at(9), 120, 75, true],
    ["Printer visit", "admin", at(11, 30), 60, 60, true],
    ["Mentor call", "people", at(14), 45, 45, true],
    ["Edit the catalogue again", "deep", at(15), 90, 30, false],
  ],
  [
    ["Yoga", "health", at(7, 15), 45, 45, true],
    ["Send the catalogue", "deep", at(9), 90, 90, true],
    ["Expenses", "admin", at(11), 30, 30, true],
    ["Studio visit", "people", at(13), 90, 75, true],
    ["Tidy the desk", "home", at(16), 15, 15, true],
  ],
  [
    ["Farmers’ market", "home", at(9, 30), 60, 60, true],
    ["Repair the bike", "home", at(14), 60, 30, false],
    ["Read for book club", "people", at(17), 60, 45, true],
  ],
]

const review = (date: Date, isToday: boolean, tasks: ReadonlyArray<Task>): ReviewDay => {
  const listed = tasks.filter((task) => task.start !== null || task.done || task.focused > 0)
  return {
    key: isToday ? "today" : shortWeekday(date),
    date,
    isToday,
    tasks: listed,
    planned: listed.reduce((sum, task) => sum + task.minutes, 0),
    focused: listed.reduce((sum, task) => sum + task.focused / 60, 0),
    done: listed.filter((task) => task.done).length,
    total: listed.length,
  }
}

/** The past seven days, oldest first: six example days and today as its tasks stand now. */
export const reviewWeek = (now: Date, today: ReadonlyArray<Task>): ReadonlyArray<ReviewDay> => {
  const past = [6, 5, 4, 3, 2, 1].map((ago) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago)
    const tasks = (PAST[date.getDay()] ?? []).map(
      ([title, category, start, minutes, focused, done], index): Task => ({
        id: `past-${ago}-${index}`,
        title,
        category,
        start,
        minutes,
        focused: focused * 60,
        done,
      }),
    )
    return review(date, false, tasks)
  })
  return [...past, review(now, true, today)]
}

/** The totals of a week, with the minutes focused on each kind of task, most first. */
export const weekTotals = (week: ReadonlyArray<ReviewDay>) => {
  const sum = (pick: (day: ReviewDay) => number) => week.reduce((all, day) => all + pick(day), 0)
  return {
    planned: sum((day) => day.planned),
    focused: sum((day) => day.focused),
    done: sum((day) => day.done),
    total: sum((day) => day.total),
    categories: CATEGORY_IDS.map((id) => ({
      id,
      minutes: sum((day) =>
        day.tasks.reduce((all, task) => all + (task.category === id ? task.focused / 60 : 0), 0),
      ),
    })).toSorted((a, b) => b.minutes - a.minutes),
  }
}
