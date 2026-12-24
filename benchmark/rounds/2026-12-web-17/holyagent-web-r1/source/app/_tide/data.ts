// The example content every vision shares: the categories, today's tasks and the past week.

export const CATEGORIES = ["work", "errands", "health", "learning", "people"] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  work: "Work",
  errands: "Errands",
  health: "Health",
  learning: "Learning",
  people: "People",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** How long the task is planned to take. */
  readonly minutes: number
  /** Minutes after midnight, or null while the task waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus already spent on the task, without a run in progress. */
  readonly focused: number
}

const at = (hours: number, minutes = 0) => hours * 60 + minutes

export const TODAY: ReadonlyArray<Task> = [
  {
    id: "run",
    title: "Morning run",
    category: "health",
    minutes: 30,
    start: at(7),
    done: true,
    focused: 30 * 60,
  },
  {
    id: "landlord",
    title: "Reply to the landlord",
    category: "errands",
    minutes: 15,
    start: at(8, 30),
    done: true,
    focused: 12 * 60,
  },
  {
    id: "grant",
    title: "Draft the grant summary",
    category: "work",
    minutes: 90,
    start: at(9),
    done: false,
    focused: 35 * 60,
  },
  {
    id: "mira",
    title: "Call with Mira",
    category: "people",
    minutes: 45,
    start: at(11),
    done: false,
    focused: 0,
  },
  {
    id: "market",
    title: "Vegetable market",
    category: "errands",
    minutes: 45,
    start: at(12, 30),
    done: false,
    focused: 0,
  },
  {
    id: "signup",
    title: "Fix the signup form",
    category: "work",
    minutes: 75,
    start: at(14),
    done: false,
    focused: 0,
  },
  {
    id: "spanish",
    title: "Spanish lesson",
    category: "learning",
    minutes: 60,
    start: at(17),
    done: false,
    focused: 0,
  },
  {
    id: "dinner",
    title: "Dinner with Jonas",
    category: "people",
    minutes: 90,
    start: at(19),
    done: false,
    focused: 0,
  },
  {
    id: "read",
    title: "Read two chapters",
    category: "learning",
    minutes: 45,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "plants",
    title: "Water the balcony",
    category: "errands",
    minutes: 15,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "stretch",
    title: "Stretch and unwind",
    category: "health",
    minutes: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "lisbon",
    title: "Plan the Lisbon trip",
    category: "people",
    minutes: 60,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "slides",
    title: "Outline Monday's slides",
    category: "work",
    minutes: 120,
    start: null,
    done: false,
    focused: 0,
  },
]

/** A task of a past day: what was planned and how long it was really worked on, in minutes. */
export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

const past = (
  title: string,
  category: Category,
  start: number,
  minutes: number,
  focused: number,
  done = true,
): PastTask => ({ title, category, start, minutes, focused, done })

const DAYS: ReadonlyArray<readonly [name: string, tasks: ReadonlyArray<PastTask>]> = [
  [
    "Monday",
    [
      past("Morning run", "health", at(7), 30, 30),
      past("Outline the grant", "work", at(9), 120, 105),
      past("Reply to the insurer", "errands", at(11, 30), 15, 15),
      past("Lunch with the team", "people", at(12, 30), 60, 60),
      past("Review the signup flow", "work", at(14), 90, 70),
      past("Spanish homework", "learning", at(18), 45, 0, false),
    ],
  ],
  [
    "Tuesday",
    [
      past("Grant interviews", "work", at(9), 150, 150),
      past("Call the dentist", "errands", at(12), 15, 10),
      past("Write up the notes", "work", at(13, 30), 90, 85),
      past("Climbing", "health", at(17, 30), 90, 90),
      past("Read a chapter", "learning", at(21), 45, 40),
    ],
  ],
  [
    "Wednesday",
    [
      past("Plan the sprint", "work", at(9), 60, 45),
      past("Fix the export", "work", at(10, 30), 120, 40, false),
      past("Collect the parcel", "errands", at(13), 30, 25),
      past("Coffee with Aino", "people", at(15), 45, 45),
      past("Yoga", "health", at(18), 60, 0, false),
      past("Spanish homework", "learning", at(20), 45, 0, false),
    ],
  ],
  [
    "Thursday",
    [
      past("Morning run", "health", at(7), 30, 30),
      past("Fix the export", "work", at(9), 120, 115),
      past("Check in with Mira", "people", at(11, 30), 30, 30),
      past("Write the changelog", "work", at(13), 60, 50),
      past("Spanish lesson", "learning", at(17), 60, 60),
      past("Cook for the week", "errands", at(18, 30), 75, 60),
    ],
  ],
  [
    "Friday",
    [
      past("Demo and questions", "work", at(10), 60, 60),
      past("Close the week", "work", at(11, 30), 45, 45),
      past("Pay the bills", "errands", at(13), 30, 20),
      past("Read two chapters", "learning", at(16), 60, 25, false),
      past("Film night", "people", at(20), 120, 120),
    ],
  ],
  [
    "Saturday",
    [
      past("Long run", "health", at(9), 75, 75),
      past("Farmers' market", "errands", at(11), 60, 50),
      past("Repair the bike", "errands", at(15), 60, 0, false),
    ],
  ],
  [
    "Sunday",
    [
      past("Breakfast with family", "people", at(10), 90, 90),
      past("Spanish homework", "learning", at(14), 45, 45),
      past("Plan the week", "work", at(18), 30, 25),
    ],
  ],
]

export interface PastDay {
  readonly name: string
  readonly short: string
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const sum = (numbers: ReadonlyArray<number>) => numbers.reduce((total, one) => total + one, 0)

/** The past calendar week, Monday to Sunday, with each day's totals worked out from its tasks. */
export const WEEK: ReadonlyArray<PastDay> = DAYS.map(([name, tasks]) => ({
  name,
  short: name.slice(0, 3),
  tasks,
  planned: sum(tasks.map((task) => task.minutes)),
  focused: sum(tasks.map((task) => task.focused)),
  done: tasks.filter((task) => task.done).length,
}))

export const WEEK_TOTAL = {
  planned: sum(WEEK.map((day) => day.planned)),
  focused: sum(WEEK.map((day) => day.focused)),
  done: sum(WEEK.map((day) => day.done)),
  tasks: sum(WEEK.map((day) => day.tasks.length)),
}

/** Focused minutes per category over the past week, the most first. */
export const WEEK_CATEGORIES = CATEGORIES.map((category) => ({
  category,
  focused: sum(
    WEEK.flatMap((day) => day.tasks)
      .filter((task) => task.category === category)
      .map((task) => task.focused),
  ),
})).toSorted((a, b) => b.focused - a.focused)
