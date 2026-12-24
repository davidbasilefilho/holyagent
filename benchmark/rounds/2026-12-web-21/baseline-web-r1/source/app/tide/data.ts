/**
 * The example content every vision starts from. All of it lives in memory: the visions share one
 * example day, Wednesday 23 December 2026, whose clock starts at 10:42 when a page is opened and
 * runs on from there.
 */

export const CATEGORIES = [
  { id: "deep", name: "Deep work" },
  { id: "meet", name: "Meetings" },
  { id: "admin", name: "Admin" },
  { id: "move", name: "Movement" },
  { id: "home", name: "Home" },
] as const

export type CategoryId = (typeof CATEGORIES)[number]["id"]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, always a multiple of {@link STEP}. */
  readonly minutes: number
  /** Minutes after midnight, or null while the task waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
}

/** A stretch of focus on a task, in seconds after midnight. `to` is null while it still runs. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number | null
}

/** The day runs from 06:00 to midnight, in steps of a quarter of an hour. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const STEP = 15
export const HOURS = Array.from({ length: 19 }, (_, index) => 6 + index)

export const LENGTHS = [15, 30, 45, 60, 90, 120] as const

const at = (hours: number, minutes = 0) => hours * 60 + minutes

/** The moment the example day opens at, in seconds after midnight. */
export const OPENING = at(10, 42) * 60

export const TODAY = {
  weekday: "Wednesday",
  short: "Wed",
  day: 23,
  month: "December",
  year: 2026,
  iso: "2026-12-23",
} as const

export const TASKS: ReadonlyArray<Task> = [
  {
    id: "run",
    title: "Run along the harbour",
    category: "move",
    minutes: 30,
    start: at(7),
    done: true,
  },
  {
    id: "mail",
    title: "Answer overnight mail",
    category: "admin",
    minutes: 30,
    start: at(8, 15),
    done: true,
  },
  {
    id: "outline",
    title: "Outline the tide chapter",
    category: "deep",
    minutes: 45,
    start: at(8, 45),
    done: true,
  },
  {
    id: "standup",
    title: "Team stand-up",
    category: "meet",
    minutes: 15,
    start: at(9, 45),
    done: true,
  },
  {
    id: "draft",
    title: "Draft the tide chapter",
    category: "deep",
    minutes: 90,
    start: at(10),
    done: false,
  },
  {
    id: "walk",
    title: "Walk to the lighthouse",
    category: "move",
    minutes: 45,
    start: at(12, 30),
    done: false,
  },
  {
    id: "printer",
    title: "Call with the printer",
    category: "meet",
    minutes: 45,
    start: at(14),
    done: false,
  },
  {
    id: "layout",
    title: "Review the map layout",
    category: "deep",
    minutes: 60,
    start: at(15, 30),
    done: false,
  },
  {
    id: "dinner",
    title: "Cook fish stew",
    category: "home",
    minutes: 60,
    start: at(18, 30),
    done: false,
  },
  {
    id: "cover",
    title: "Sketch the cover",
    category: "deep",
    minutes: 60,
    start: null,
    done: false,
  },
  {
    id: "parcels",
    title: "Post the parcels",
    category: "home",
    minutes: 30,
    start: null,
    done: false,
  },
  {
    id: "dentist",
    title: "Book the dentist",
    category: "admin",
    minutes: 15,
    start: null,
    done: false,
  },
  {
    id: "stretch",
    title: "Stretch and roll",
    category: "move",
    minutes: 30,
    start: null,
    done: false,
  },
  {
    id: "invoices",
    title: "Send two invoices",
    category: "admin",
    minutes: 45,
    start: null,
    done: false,
  },
  {
    id: "plants",
    title: "Water the plants",
    category: "home",
    minutes: 15,
    start: null,
    done: false,
  },
]

export const SESSIONS: ReadonlyArray<Session> = [
  { taskId: "run", from: at(7, 2) * 60, to: at(7, 32) * 60 },
  { taskId: "mail", from: at(8, 16) * 60, to: at(8, 40) * 60 },
  { taskId: "outline", from: at(8, 46) * 60, to: at(9, 28) * 60 },
  { taskId: "standup", from: at(9, 45) * 60, to: at(10) * 60 },
  { taskId: "draft", from: at(10, 3) * 60, to: at(10, 39) * 60 },
]

/** A finished day keeps, for each planned task, how long it was focused and whether it was done. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly weekday: string
  readonly short: string
  readonly day: number
  readonly tasks: ReadonlyArray<PastTask>
}

type Row = readonly [string, CategoryId, number, number, number, 0 | 1]

const past = (weekday: string, day: number, rows: ReadonlyArray<Row>): PastDay => ({
  weekday,
  short: weekday.slice(0, 3),
  day,
  tasks: rows.map(([title, category, start, minutes, focused, done]) => ({
    title,
    category,
    start,
    minutes,
    focused,
    done: done === 1,
  })),
})

/** The six days before the example day. Today joins them, live, as the seventh. */
export const PAST_DAYS: ReadonlyArray<PastDay> = [
  past("Thursday", 17, [
    ["Swim", "move", at(7), 45, 45, 1],
    ["Read the survey notes", "deep", at(9), 90, 82, 1],
    ["Team stand-up", "meet", at(10, 45), 15, 15, 1],
    ["Write chapter two", "deep", at(11), 120, 104, 1],
    ["Plan with Noor", "meet", at(14), 60, 55, 1],
    ["File receipts", "admin", at(16), 30, 0, 0],
    ["Shop for the week", "home", at(17, 30), 45, 40, 1],
  ]),
  past("Friday", 18, [
    ["Answer mail", "admin", at(8, 30), 30, 28, 1],
    ["Edit chapter two", "deep", at(9, 15), 120, 112, 1],
    ["Team stand-up", "meet", at(11, 30), 15, 15, 1],
    ["Lunch walk", "move", at(12, 30), 30, 30, 1],
    ["Chart the currents", "deep", at(13, 30), 120, 96, 1],
    ["Call the archive", "meet", at(16), 30, 24, 1],
    ["Cook for friends", "home", at(18, 30), 90, 90, 1],
  ]),
  past("Saturday", 19, [
    ["Long run", "move", at(8), 60, 58, 1],
    ["Fix the back gate", "home", at(10, 30), 90, 45, 0],
    ["Sort the photos", "home", at(14), 60, 20, 0],
  ]),
  past("Sunday", 20, [
    ["Swim", "move", at(9), 45, 45, 1],
    ["Clean the kitchen", "home", at(11), 45, 40, 1],
    ["Plan the week", "admin", at(17), 30, 25, 1],
  ]),
  past("Monday", 21, [
    ["Answer mail", "admin", at(8, 30), 45, 45, 1],
    ["Team stand-up", "meet", at(9, 45), 15, 15, 1],
    ["Write chapter three", "deep", at(10), 120, 74, 0],
    ["Budget review", "meet", at(13, 30), 90, 90, 1],
    ["Chase two contracts", "admin", at(15, 30), 45, 20, 0],
    ["Yoga", "move", at(18), 45, 0, 0],
  ]),
  past("Tuesday", 22, [
    ["Run along the harbour", "move", at(7), 30, 30, 1],
    ["Write chapter three", "deep", at(8, 30), 120, 118, 1],
    ["Team stand-up", "meet", at(10, 45), 15, 14, 1],
    ["Draw the depth charts", "deep", at(11), 90, 78, 1],
    ["Talk with the editor", "meet", at(14), 45, 45, 1],
    ["Update the ledger", "admin", at(15, 15), 45, 38, 1],
    ["Laundry", "home", at(18), 30, 30, 1],
  ]),
]
