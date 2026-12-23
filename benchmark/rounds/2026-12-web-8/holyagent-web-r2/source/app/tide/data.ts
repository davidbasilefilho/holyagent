/** The kinds of task, shared by every vision; each vision gives them its own look. */
export const CATEGORIES = ["deep", "meeting", "admin", "health", "home"] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_NAME: Readonly<Record<Category, string>> = {
  deep: "Deep work",
  meeting: "Meetings",
  admin: "Admin",
  health: "Health",
  home: "Personal",
}

/** One task. Times are minutes after midnight, lengths are minutes. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  readonly duration: number
  /** When the task starts, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Minutes of focus logged so far; fractional while the timer runs. */
  readonly focused: number
}

/** One stretch of focus, in minutes after midnight. */
export interface Session {
  readonly id: number
  readonly taskId: string
  readonly start: number
  readonly end: number
}

/** The hours the planner covers, and the grid tasks snap to. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const SLOT = 15

/** When the example day opens. The clock runs on from here. */
export const OPENING_TIME = 10 * 60 + 40

const at = (hours: number, minutes = 0) => hours * 60 + minutes

export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  {
    id: "run",
    title: "Morning run",
    category: "health",
    duration: 45,
    start: at(7),
    done: true,
    focused: 45,
  },
  {
    id: "plan",
    title: "Plan the day",
    category: "admin",
    duration: 15,
    start: at(8, 30),
    done: true,
    focused: 15,
  },
  {
    id: "standup",
    title: "Team stand-up",
    category: "meeting",
    duration: 30,
    start: at(9, 30),
    done: true,
    focused: 30,
  },
  {
    id: "notes",
    title: "Write the release notes",
    category: "deep",
    duration: 75,
    start: at(10, 15),
    done: false,
    focused: 20,
  },
  {
    id: "lunch",
    title: "Lunch with Amira",
    category: "home",
    duration: 60,
    start: at(12, 30),
    done: false,
    focused: 0,
  },
  {
    id: "review",
    title: "Design review",
    category: "meeting",
    duration: 45,
    start: at(14),
    done: false,
    focused: 0,
  },
  {
    id: "login",
    title: "Fix the login redirect",
    category: "deep",
    duration: 90,
    start: at(15, 30),
    done: false,
    focused: 0,
  },
  {
    id: "dinner",
    title: "Cook dinner",
    category: "home",
    duration: 45,
    start: at(19),
    done: false,
    focused: 0,
  },
  {
    id: "jonas",
    title: "Reply to Jonas about the contract",
    category: "admin",
    duration: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "dentist",
    title: "Book the dentist",
    category: "health",
    duration: 15,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "onboarding",
    title: "Sketch the onboarding flow",
    category: "deep",
    duration: 90,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "expenses",
    title: "File the expense report",
    category: "admin",
    duration: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "chapter",
    title: "Read chapter four",
    category: "home",
    duration: 45,
    start: null,
    done: false,
    focused: 0,
  },
]

export const EXAMPLE_SESSIONS: ReadonlyArray<Session> = [
  { id: 1, taskId: "run", start: at(7), end: at(7, 45) },
  { id: 2, taskId: "plan", start: at(8, 30), end: at(8, 45) },
  { id: 3, taskId: "standup", start: at(9, 30), end: at(10) },
  { id: 4, taskId: "notes", start: at(10, 15), end: at(10, 35) },
]

/** A task of last week: what was planned, when, and how much of it was focused. */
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
  done = true,
): PastTask => ({ title, category, start, planned, focused, done })

/** Last week, Monday to Sunday. */
export const LAST_WEEK: ReadonlyArray<ReadonlyArray<PastTask>> = [
  [
    past("Plan the week", "admin", at(8, 30), 30, 30),
    past("Team stand-up", "meeting", at(9, 30), 30, 30),
    past("Outline the release notes", "deep", at(10), 90, 75),
    past("One-to-one with Priya", "meeting", at(13), 30, 30),
    past("Debug the export job", "deep", at(14), 120, 95),
    past("Swim", "health", at(18), 45, 0, false),
  ],
  [
    past("Morning run", "health", at(7), 45, 45),
    past("Team stand-up", "meeting", at(9, 30), 30, 30),
    past("Prototype the filters", "deep", at(10), 120, 120),
    past("Pay the invoices", "admin", at(13, 30), 30, 25),
    past("Test the filters", "deep", at(14, 30), 90, 80),
    past("Call the plumber", "home", at(17), 15, 15),
  ],
  [
    past("Team stand-up", "meeting", at(9, 30), 30, 30),
    past("Quarterly planning", "meeting", at(10), 120, 120),
    past("Write the migration plan", "deep", at(13, 30), 120, 45, false),
    past("Answer support mail", "admin", at(16), 45, 40),
    past("Yoga", "health", at(18, 30), 60, 0, false),
  ],
  [
    past("Morning run", "health", at(7), 45, 40),
    past("Team stand-up", "meeting", at(9, 30), 30, 30),
    past("Write the migration plan", "deep", at(10), 120, 115),
    past("Design review", "meeting", at(13), 45, 45),
    past("Rework the empty states", "deep", at(14), 90, 90),
    past("Update the roadmap", "admin", at(16), 30, 30),
    past("Piano practice", "home", at(19), 30, 30),
  ],
  [
    past("Team stand-up", "meeting", at(9, 30), 30, 30),
    past("Ship the filters", "deep", at(10), 90, 85),
    past("Tidy the backlog", "admin", at(12), 30, 30),
    past("Interview a candidate", "meeting", at(14), 60, 60),
    past("Draft the retro", "deep", at(15, 30), 60, 20, false),
  ],
  [
    past("Long run", "health", at(9), 90, 85),
    past("Food market", "home", at(11), 60, 60),
    past("Fix the bike", "home", at(15), 45, 30),
  ],
  [
    past("Read chapter three", "home", at(10), 60, 50),
    past("Meal prep", "home", at(17), 60, 45),
    past("Look over the week", "admin", at(19), 30, 0, false),
  ],
]
