/** The example content every vision shows. It lives in memory only: a reload starts the day again. */

export type Category = "deep" | "meetings" | "admin" | "health" | "home"

export const CATEGORIES: ReadonlyArray<Category> = ["deep", "meetings", "admin", "health", "home"]

export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  deep: "Deep work",
  meetings: "Meetings",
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
  /** Minutes after midnight, or null while the task waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  readonly focusedSec: number
}

/** A stretch of focused time, in seconds after midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** A task as it was left at the end of a past day. */
export interface DayTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

export interface DayRecord {
  readonly id: string
  readonly weekday: string
  readonly date: number
  readonly tasks: ReadonlyArray<DayTask>
}

/** Every time in the planner falls on a quarter of an hour. */
export const STEP = 15
/** The planned day runs from six in the morning to midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60

/** The example day. It is fixed, so the exported page and the running page always agree. */
export const TODAY = { weekday: "Thursday", date: 15, month: "October", year: 2026 } as const

const at = (hours: number, minutes = 0) => hours * 60 + minutes

/** The example clock starts here and runs in real time from the moment the page opens. */
export const FIRST_NOW_SEC = at(10, 12) * 60

export const FIRST_TASKS: ReadonlyArray<Task> = [
  {
    id: "run",
    title: "Run along the canal",
    category: "health",
    minutes: 45,
    start: at(7),
    done: true,
    focusedSec: 45 * 60,
  },
  {
    id: "plan",
    title: "Clear the inbox",
    category: "admin",
    minutes: 30,
    start: at(8, 30),
    done: true,
    focusedSec: 30 * 60,
  },
  {
    id: "guide",
    title: "Draft the onboarding guide",
    category: "deep",
    minutes: 90,
    start: at(9, 15),
    done: false,
    focusedSec: 40 * 60,
  },
  {
    id: "review",
    title: "Design review with Priya",
    category: "meetings",
    minutes: 45,
    start: at(11),
    done: false,
    focusedSec: 0,
  },
  {
    id: "lunch",
    title: "Lunch with Sam",
    category: "home",
    minutes: 60,
    start: at(12, 30),
    done: false,
    focusedSec: 0,
  },
  {
    id: "sync",
    title: "Fix the calendar sync bug",
    category: "deep",
    minutes: 75,
    start: at(14),
    done: false,
    focusedSec: 0,
  },
  {
    id: "dentist",
    title: "Call the dentist",
    category: "health",
    minutes: 15,
    start: at(16),
    done: false,
    focusedSec: 0,
  },
  {
    id: "dinner",
    title: "Cook dinner",
    category: "home",
    minutes: 45,
    start: at(18, 30),
    done: false,
    focusedSec: 0,
  },
  {
    id: "settings",
    title: "Sketch the settings page",
    category: "deep",
    minutes: 60,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "lease",
    title: "Reply to Nora about the lease",
    category: "admin",
    minutes: 15,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "interview",
    title: "Prepare questions for Friday",
    category: "meetings",
    minutes: 45,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "stretch",
    title: "Stretch and unwind",
    category: "health",
    minutes: 30,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "plants",
    title: "Repot the kitchen herbs",
    category: "home",
    minutes: 30,
    start: null,
    done: false,
    focusedSec: 0,
  },
]

export const FIRST_SESSIONS: ReadonlyArray<Session> = [
  { taskId: "run", from: at(7) * 60, to: at(7, 45) * 60 },
  { taskId: "plan", from: at(8, 30) * 60, to: at(9) * 60 },
  { taskId: "guide", from: at(9, 20) * 60, to: at(10) * 60 },
]

const task = (
  title: string,
  category: Category,
  start: number,
  minutes: number,
  focused: number,
  done = true,
): DayTask => ({ title, category, start, minutes, focused, done })

/** The six days before today. */
export const PAST_DAYS: ReadonlyArray<DayRecord> = [
  {
    id: "fri",
    weekday: "Friday",
    date: 9,
    tasks: [
      task("Write the release notes", "deep", at(9), 90, 80),
      task("Weekly check-in", "meetings", at(11), 30, 30),
      task("File the expenses", "admin", at(13), 45, 40),
      task("Test the import flow", "deep", at(14), 120, 95, false),
      task("Climbing with Ines", "health", at(18), 90, 90),
    ],
  },
  {
    id: "sat",
    weekday: "Saturday",
    date: 10,
    tasks: [
      task("Long run", "health", at(8), 75, 75),
      task("Fix the bike", "home", at(10, 30), 60, 45),
      task("Groceries for the week", "home", at(12), 45, 40),
    ],
  },
  {
    id: "sun",
    weekday: "Sunday",
    date: 11,
    tasks: [
      task("Call home", "home", at(11), 45, 45),
      task("Plan the week", "admin", at(17), 30, 25),
      task("Read about scheduling", "deep", at(19), 60, 0, false),
    ],
  },
  {
    id: "mon",
    weekday: "Monday",
    date: 12,
    tasks: [
      task("Outline the onboarding guide", "deep", at(9), 120, 110),
      task("Sprint planning", "meetings", at(11, 30), 60, 60),
      task("Answer support threads", "admin", at(14), 60, 50),
      task("Review the sync pull request", "deep", at(15, 30), 75, 60),
      task("Yoga", "health", at(18), 60, 0, false),
    ],
  },
  {
    id: "tue",
    weekday: "Tuesday",
    date: 13,
    tasks: [
      task("Rework the empty states", "deep", at(8, 30), 150, 145),
      task("Pairing with Tomas", "meetings", at(11, 30), 60, 55),
      task("Prototype the week view", "deep", at(13, 30), 120, 115),
      task("Invoices", "admin", at(16), 30, 30),
      task("Swim", "health", at(18), 45, 45),
      task("Cook for the neighbours", "home", at(19, 30), 60, 55),
    ],
  },
  {
    id: "wed",
    weekday: "Wednesday",
    date: 14,
    tasks: [
      task("Interview notes", "meetings", at(9), 60, 45),
      task("Map the settings page", "deep", at(10, 30), 90, 50, false),
      task("Renew the passport", "admin", at(13), 45, 45),
      task("One-to-one with Lea", "meetings", at(15), 45, 40),
      task("Tidy the balcony", "home", at(18), 60, 0, false),
    ],
  },
]
