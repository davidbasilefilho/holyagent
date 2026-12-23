/** The example content every vision shows. It lives in memory only; a reload brings it back. */

export type Category = "deep" | "admin" | "people" | "home" | "health"

export const CATEGORIES: ReadonlyArray<{ readonly id: Category; readonly name: string }> = [
  { id: "deep", name: "Deep work" },
  { id: "admin", name: "Admin" },
  { id: "people", name: "People" },
  { id: "home", name: "Home" },
  { id: "health", name: "Health" },
]

export const categoryName = (category: Category) =>
  CATEGORIES.find(({ id }) => id === category)?.name ?? category

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** How long the task is planned to take, a multiple of 15. */
  readonly minutes: number
  /** When it starts, in minutes from midnight, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus spent on it so far. */
  readonly focused: number
}

/** A stretch of focus as it really happened, in seconds from midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** The example day opens at 10:24. */
export const OPENING_TIME = (10 * 60 + 24) * 60

const at = (hour: number, minute = 0) => hour * 60 + minute

export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  {
    id: "run",
    title: "Run along the harbour",
    category: "health",
    minutes: 45,
    start: at(7),
    done: true,
    focused: 45 * 60,
  },
  {
    id: "mail",
    title: "Clear the inbox",
    category: "admin",
    minutes: 30,
    start: at(8, 30),
    done: true,
    focused: 26 * 60,
  },
  {
    id: "grant",
    title: "Draft the grant proposal",
    category: "deep",
    minutes: 75,
    start: at(9),
    done: true,
    focused: 68 * 60,
  },
  {
    id: "interview",
    title: "Edit the interview with Marta",
    category: "deep",
    minutes: 90,
    start: at(10, 15),
    done: false,
    focused: 8 * 60,
  },
  {
    id: "lunch",
    title: "Lunch with Priya",
    category: "people",
    minutes: 60,
    start: at(12, 30),
    done: false,
    focused: 0,
  },
  {
    id: "budget",
    title: "Review the budget",
    category: "admin",
    minutes: 45,
    start: at(14),
    done: false,
    focused: 0,
  },
  {
    id: "tap",
    title: "Fix the kitchen tap",
    category: "home",
    minutes: 30,
    start: at(17, 30),
    done: false,
    focused: 0,
  },
  {
    id: "swim",
    title: "Evening swim",
    category: "health",
    minutes: 45,
    start: at(19),
    done: false,
    focused: 0,
  },
  {
    id: "poster",
    title: "Sketch the fair poster",
    category: "deep",
    minutes: 60,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "grandpa",
    title: "Call Grandpa",
    category: "people",
    minutes: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "dentist",
    title: "Book the dentist",
    category: "health",
    minutes: 15,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "fern",
    title: "Repot the fern",
    category: "home",
    minutes: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "invoice",
    title: "Send two invoices",
    category: "admin",
    minutes: 15,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "chapter",
    title: "Read for book club",
    category: "home",
    minutes: 45,
    start: null,
    done: false,
    focused: 0,
  },
]

export const EXAMPLE_SESSIONS: ReadonlyArray<Session> = [
  { taskId: "run", from: at(7) * 60, to: at(7, 45) * 60 },
  { taskId: "mail", from: at(8, 32) * 60, to: at(8, 58) * 60 },
  { taskId: "grant", from: at(9, 4) * 60, to: at(10, 12) * 60 },
  { taskId: "interview", from: at(10, 16) * 60, to: at(10, 24) * 60 },
]

/** A task as the weekly review remembers it. Times are minutes. */
export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

const past = (
  title: string,
  category: Category,
  start: number,
  planned: number,
  focused: number,
): PastTask => ({ title, category, start, planned, focused, done: focused > planned / 2 })

/** One past day for each weekday, from Sunday (0) to Saturday (6). */
const PAST_DAYS: ReadonlyArray<ReadonlyArray<PastTask>> = [
  [
    past("Long walk to the lighthouse", "health", at(9, 30), 90, 90),
    past("Cook for the week", "home", at(12), 75, 60),
    past("Call Mum", "people", at(17), 30, 30),
    past("Sort photographs", "home", at(19), 45, 0),
  ],
  [
    past("Plan the week", "admin", at(8, 30), 30, 30),
    past("Outline the grant proposal", "deep", at(9), 120, 105),
    past("Team meeting", "people", at(11, 30), 45, 45),
    past("Research the archive", "deep", at(13, 30), 90, 75),
    past("Expenses", "admin", at(15, 30), 45, 15),
    past("Swim", "health", at(18), 45, 45),
  ],
  [
    past("Clear the inbox", "admin", at(8, 30), 30, 30),
    past("Interview with Marta", "deep", at(9, 30), 90, 90),
    past("Transcribe the interview", "deep", at(11, 15), 75, 60),
    past("Coffee with Jonas", "people", at(14), 45, 45),
    past("Write captions", "deep", at(15), 60, 45),
    past("Groceries", "home", at(17, 30), 45, 45),
    past("Stretch", "health", at(20), 15, 15),
  ],
  [
    past("Dentist forms", "admin", at(8, 45), 30, 0),
    past("Draft section one", "deep", at(9, 30), 120, 60),
    past("Lunch with Aiko", "people", at(12, 30), 60, 60),
    past("Fix the bike", "home", at(16), 60, 15),
    past("Run", "health", at(18, 30), 45, 0),
  ],
  [
    past("Clear the inbox", "admin", at(8, 30), 30, 30),
    past("Draft section two", "deep", at(9), 120, 120),
    past("Edit section one", "deep", at(11, 15), 75, 75),
    past("Call the printer", "admin", at(13, 30), 30, 30),
    past("Review with Priya", "people", at(14, 15), 60, 60),
    past("Lay out the booklet", "deep", at(15, 30), 90, 75),
    past("Swim", "health", at(18), 45, 45),
    past("Read", "home", at(20, 30), 45, 30),
  ],
  [
    past("Invoices", "admin", at(9), 45, 45),
    past("Proofread the booklet", "deep", at(10), 90, 75),
    past("Lunch with the studio", "people", at(12, 30), 75, 75),
    past("Tidy the workshop", "home", at(15), 60, 30),
    past("Run", "health", at(17), 45, 45),
  ],
  [
    past("Market", "home", at(9), 60, 60),
    past("Repaint the shelf", "home", at(11), 90, 45),
    past("Football with the kids", "health", at(14, 30), 60, 60),
    past("Dinner at Leo's", "people", at(18, 30), 90, 90),
  ],
]

export const pastTasksOf = (weekdayIndex: number) => PAST_DAYS[weekdayIndex] ?? []
