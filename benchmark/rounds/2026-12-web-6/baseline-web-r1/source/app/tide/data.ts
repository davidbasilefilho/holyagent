/**
 * Everything the five visions show: one example day and the week before it, held in memory.
 * The day is a fixed example, so its clock starts at {@link CLOCK_START} and runs on from there.
 */

export const CATEGORIES = ["deep", "people", "admin", "health", "home"] as const

/** What kind of work a task is. */
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABEL: Readonly<Record<Category, string>> = {
  deep: "Deep work",
  people: "People",
  admin: "Admin",
  health: "Health",
  home: "Home",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** The planned length, in minutes, always a multiple of {@link STEP}. */
  readonly minutes: number
  /** The minute of the day it starts at, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus spent on it so far. */
  readonly focused: number
}

/** The planning grid: tasks start and end on a quarter of an hour. */
export const STEP = 15
/** The first and last minute of the plannable day: 06:00 to midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60

export const TODAY = {
  weekday: "Monday",
  weekdayShort: "Mon",
  day: 19,
  month: "October",
  monthShort: "Oct",
  year: 2026,
} as const

/** Where the example clock starts, in seconds since midnight: 10:24. */
export const CLOCK_START = (10 * 60 + 24) * 60

const at = (hour: number, minute = 0) => hour * 60 + minute

export const TASKS: ReadonlyArray<Task> = [
  {
    id: "swim",
    title: "Swim before work",
    category: "health",
    minutes: 45,
    start: at(7),
    done: true,
    focused: 45 * 60,
  },
  {
    id: "inbox",
    title: "Clear the inbox",
    category: "admin",
    minutes: 30,
    start: at(8, 30),
    done: true,
    focused: 26 * 60,
  },
  {
    id: "onboarding",
    title: "Sketch the onboarding flow",
    category: "deep",
    minutes: 60,
    start: at(9),
    done: true,
    focused: 52 * 60,
  },
  {
    id: "brief",
    title: "Write the launch brief",
    category: "deep",
    minutes: 90,
    start: at(10, 15),
    done: false,
    focused: 8 * 60,
  },
  {
    id: "lunch",
    title: "Lunch with Ines",
    category: "people",
    minutes: 60,
    start: at(12, 30),
    done: false,
    focused: 0,
  },
  {
    id: "review",
    title: "Design review",
    category: "people",
    minutes: 45,
    start: at(14),
    done: false,
    focused: 0,
  },
  {
    id: "electricity",
    title: "Pay the electricity bill",
    category: "home",
    minutes: 15,
    start: at(17),
    done: false,
    focused: 0,
  },
  {
    id: "cook",
    title: "Cook for four",
    category: "home",
    minutes: 75,
    start: at(18, 30),
    done: false,
    focused: 0,
  },
  {
    id: "notes",
    title: "Read the interview notes",
    category: "deep",
    minutes: 45,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "landlord",
    title: "Reply to the landlord",
    category: "home",
    minutes: 15,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "offsite",
    title: "Plan the offsite agenda",
    category: "people",
    minutes: 60,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "walk",
    title: "Walk around the lake",
    category: "health",
    minutes: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "expenses",
    title: "File the expenses",
    category: "admin",
    minutes: 30,
    start: null,
    done: false,
    focused: 0,
  },
]

export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  /** Minutes planned. */
  readonly planned: number
  /** Minutes focused. */
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly weekday: string
  readonly short: string
  readonly day: number
  readonly tasks: ReadonlyArray<PastTask>
}

type Row = readonly [Category, string, start: number, planned: number, focused: number, done: 0 | 1]

const day = (weekday: string, date: number, rows: ReadonlyArray<Row>): PastDay => ({
  weekday,
  short: weekday.slice(0, 3),
  day: date,
  tasks: rows.map(([category, title, start, planned, focused, done]) => ({
    title,
    category,
    start,
    planned,
    focused,
    done: done === 1,
  })),
})

/** Last week, Monday to Sunday. Every figure a review shows is counted from these tasks. */
export const LAST_WEEK: ReadonlyArray<PastDay> = [
  day("Monday", 12, [
    ["health", "Swim before work", at(7), 45, 45, 1],
    ["admin", "Plan the week", at(8, 45), 30, 24, 1],
    ["deep", "Outline the launch brief", at(9, 30), 90, 78, 1],
    ["people", "Team planning", at(13), 60, 55, 1],
    ["home", "Order groceries", at(18), 15, 0, 0],
  ]),
  day("Tuesday", 13, [
    ["deep", "Prototype the empty states", at(9), 120, 116, 1],
    ["deep", "Write the usability script", at(11, 30), 60, 52, 1],
    ["people", "Coffee with Teo", at(14), 30, 30, 1],
    ["admin", "Sort the invoices", at(15), 45, 38, 1],
    ["health", "Walk around the lake", at(17, 30), 30, 28, 1],
    ["home", "Fix the bike light", at(19), 30, 24, 1],
  ]),
  day("Wednesday", 14, [
    ["people", "Interview, first person", at(9, 30), 60, 57, 1],
    ["people", "Interview, second person", at(11), 60, 60, 1],
    ["deep", "Summarise the interviews", at(13, 30), 90, 31, 0],
    ["admin", "Travel claim", at(16), 30, 0, 0],
  ]),
  day("Thursday", 15, [
    ["health", "Swim before work", at(7), 45, 40, 1],
    ["deep", "Summarise the interviews", at(9), 90, 88, 1],
    ["people", "Design review", at(11), 45, 45, 1],
    ["deep", "Rework the onboarding copy", at(13, 30), 75, 60, 1],
    ["home", "Call the plumber", at(17), 15, 9, 1],
  ]),
  day("Friday", 16, [
    ["admin", "Clear the inbox", at(8, 45), 30, 27, 1],
    ["deep", "Polish the prototype", at(9, 30), 120, 74, 0],
    ["people", "Demo for the team", at(14), 45, 45, 1],
    ["admin", "Write the weekly note", at(16), 30, 26, 1],
  ]),
  day("Saturday", 17, [
    ["health", "Long run", at(9), 75, 71, 1],
    ["home", "Repot the plants", at(11), 45, 30, 1],
    ["home", "Clean the kitchen", at(16), 45, 0, 0],
  ]),
  day("Sunday", 18, [
    ["home", "Bake bread", at(10), 60, 52, 1],
    ["people", "Call home", at(17), 30, 30, 1],
  ]),
]

export const LAST_WEEK_LABEL = "12 to 18 October"

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

export interface DayFigures {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
  /** Focused time over planned time, 0 to 1. */
  readonly share: number
}

export const figuresOf = (tasks: ReadonlyArray<PastTask>): DayFigures => {
  const planned = sum(tasks.map((task) => task.planned))
  const focused = sum(tasks.map((task) => task.focused))
  return {
    planned,
    focused,
    done: tasks.filter((task) => task.done).length,
    count: tasks.length,
    share: planned === 0 ? 0 : focused / planned,
  }
}

/** Last week's days with their figures. */
export const WEEK_DAYS = LAST_WEEK.map((entry) => ({ ...entry, ...figuresOf(entry.tasks) }))

/** The whole of last week. */
export const WEEK_TOTAL = figuresOf(LAST_WEEK.flatMap((entry) => entry.tasks))

/** The day with the most focused time. */
export const BEST_DAY = WEEK_DAYS.reduce((best, entry) =>
  entry.focused > best.focused ? entry : best,
)

/** Focused minutes by category last week, most first. */
export const WEEK_CATEGORIES = CATEGORIES.map((category) => {
  const own = LAST_WEEK.flatMap((entry) => entry.tasks).filter((task) => task.category === category)
  return {
    category,
    label: CATEGORY_LABEL[category],
    focused: sum(own.map((task) => task.focused)),
    planned: sum(own.map((task) => task.planned)),
  }
}).toSorted((a, b) => b.focused - a.focused)
