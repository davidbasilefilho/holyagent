/** The kinds of task. Every vision gives each kind its own mark as well as its name. */
export type Category = "deep" | "admin" | "people" | "home" | "health"

export const CATEGORIES: ReadonlyArray<Category> = ["deep", "admin", "people", "home", "health"]

export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  deep: "Deep work",
  admin: "Admin",
  people: "People",
  home: "Home",
  health: "Health",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** The planned length in minutes, a multiple of a quarter of an hour. */
  readonly minutes: number
  /** When it starts, in minutes after midnight, or null while it waits to be scheduled. */
  readonly start: number | null
  /** How long it has been focused on, in seconds. */
  readonly focused: number
  readonly done: boolean
}

/** A stretch of focus on a task, in minutes after midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** One task of a day in the weekly review. */
export interface ReviewEntry {
  readonly title: string
  readonly category: Category
  readonly start: number | null
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

export interface ReviewDay {
  readonly weekday: string
  readonly date: string
  readonly today: boolean
  readonly entries: ReadonlyArray<ReviewEntry>
}

/** The timeline runs from six in the morning to midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const SLOT = 15
export const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, i) => DAY_START / 60 + i,
)

/** The example day, and the time its clock starts from, so every vision opens on the same moment. */
export const TODAY = { weekday: "Thursday", day: 14, month: "May", year: 2026 } as const
export const OPENING_CLOCK = 10 * 60 + 24

const at = (hour: number, minute = 0) => hour * 60 + minute

export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  {
    id: "run",
    title: "Morning run",
    category: "health",
    minutes: 45,
    start: at(7),
    focused: 45 * 60,
    done: true,
  },
  {
    id: "mail",
    title: "Clear the inbox",
    category: "admin",
    minutes: 30,
    start: at(8, 30),
    focused: 24 * 60,
    done: true,
  },
  {
    id: "budget",
    title: "Review Nadia's budget",
    category: "people",
    minutes: 45,
    start: at(9, 15),
    focused: 41 * 60,
    done: true,
  },
  {
    id: "workshop",
    title: "Draft the workshop outline",
    category: "deep",
    minutes: 90,
    start: at(10, 15),
    focused: 9 * 60,
    done: false,
  },
  {
    id: "lunch",
    title: "Lunch with Omar",
    category: "people",
    minutes: 60,
    start: at(12, 30),
    focused: 0,
    done: false,
  },
  {
    id: "release",
    title: "Write the release notes",
    category: "deep",
    minutes: 60,
    start: at(14),
    focused: 0,
    done: false,
  },
  {
    id: "dentist",
    title: "Call the dentist",
    category: "admin",
    minutes: 15,
    start: at(15, 30),
    focused: 0,
    done: false,
  },
  {
    id: "groceries",
    title: "Buy groceries",
    category: "home",
    minutes: 45,
    start: at(18),
    focused: 0,
    done: false,
  },
  {
    id: "onboarding",
    title: "Sketch the onboarding flow",
    category: "deep",
    minutes: 120,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "train",
    title: "Book train tickets",
    category: "admin",
    minutes: 30,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "grandma",
    title: "Call Grandma",
    category: "people",
    minutes: 45,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "plants",
    title: "Water the plants",
    category: "home",
    minutes: 15,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "stretch",
    title: "Stretch and breathe",
    category: "health",
    minutes: 30,
    start: null,
    focused: 0,
    done: false,
  },
]

export const EXAMPLE_SESSIONS: ReadonlyArray<Session> = [
  { taskId: "run", from: at(7), to: at(7, 45) },
  { taskId: "mail", from: at(8, 32), to: at(8, 56) },
  { taskId: "budget", from: at(9, 17), to: at(9, 58) },
  { taskId: "workshop", from: at(10, 15), to: at(10, 24) },
]

type Row = readonly [string, Category, number, number, number, boolean]

const day = (weekday: string, date: number, rows: ReadonlyArray<Row>): ReviewDay => ({
  weekday,
  date: `${date} May`,
  today: false,
  entries: rows.map(([title, category, start, planned, focused, done]) => ({
    title,
    category,
    start,
    planned,
    focused,
    done,
  })),
})

/** The six days before today. Today itself joins the review live, from the planner. */
export const PAST_DAYS: ReadonlyArray<ReviewDay> = [
  day("Friday", 8, [
    ["Fix the export bug", "deep", at(9), 120, 105, true],
    ["Team check-in", "people", at(11, 15), 30, 30, true],
    ["Send invoices", "admin", at(13), 45, 30, true],
    ["Review pull requests", "deep", at(14), 90, 45, false],
    ["Swim", "health", at(17, 30), 60, 60, true],
  ]),
  day("Saturday", 9, [
    ["Clean the kitchen", "home", at(10), 60, 45, true],
    ["Repair the bike", "home", at(11, 30), 90, 90, true],
    ["Dinner with Lea", "people", at(19), 120, 120, true],
  ]),
  day("Sunday", 10, [
    ["Long walk", "health", at(9, 30), 90, 90, true],
    ["Plan the week", "admin", at(17), 30, 15, true],
  ]),
  day("Monday", 11, [
    ["Outline the quarter plan", "deep", at(9), 120, 120, true],
    ["Budget questions", "admin", at(11, 30), 45, 45, true],
    ["Interview notes", "people", at(13, 30), 60, 45, true],
    ["Prototype the calendar", "deep", at(14, 45), 120, 75, false],
    ["Laundry", "home", at(18), 30, 30, true],
  ]),
  day("Tuesday", 12, [
    ["Prototype the calendar", "deep", at(9), 150, 150, true],
    ["Lunch with the team", "people", at(12), 60, 60, true],
    ["Write test plan", "deep", at(13, 30), 90, 75, true],
    ["Renew the insurance", "admin", at(15, 30), 30, 15, true],
    ["Yoga", "health", at(18), 60, 60, true],
  ]),
  day("Wednesday", 13, [
    ["Customer calls", "people", at(9, 30), 90, 90, true],
    ["Expense report", "admin", at(11, 15), 45, 0, false],
    ["Write the design notes", "deep", at(13), 120, 60, false],
    ["Pick up the parcel", "home", at(17), 30, 30, true],
  ]),
]
