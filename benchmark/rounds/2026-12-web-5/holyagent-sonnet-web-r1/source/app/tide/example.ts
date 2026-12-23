import { reviewWeek, type Session, type Task, type WeekDay, type WeekEntry } from "./model"

// The example content every vision shares: one day in progress and the week before it.

const at = (hours: number, minutes = 0) => hours * 60 + minutes

/** The time of day the example opens at, in seconds. From there the clock runs in real time. */
export const OPENING_CLOCK = at(10, 42) * 60

export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  {
    id: 1,
    title: "Run along the canal",
    category: "health",
    minutes: 45,
    start: at(7),
    done: true,
    focused: 43 * 60,
  },
  {
    id: 2,
    title: "Reply to the landlord",
    category: "admin",
    minutes: 30,
    start: at(9),
    done: true,
    focused: 26 * 60,
  },
  {
    id: 3,
    title: "Draft the grant summary",
    category: "deep",
    minutes: 90,
    start: at(10, 15),
    done: false,
    focused: 24 * 60,
  },
  {
    id: 4,
    title: "Lunch with Priya",
    category: "home",
    minutes: 60,
    start: at(13),
    done: false,
    focused: 0,
  },
  {
    id: 5,
    title: "Review the museum floor plan",
    category: "deep",
    minutes: 75,
    start: at(14, 30),
    done: false,
    focused: 0,
  },
  {
    id: 6,
    title: "Portuguese lesson",
    category: "learning",
    minutes: 45,
    start: at(17),
    done: false,
    focused: 0,
  },
  {
    id: 7,
    title: "Book the dentist",
    category: "admin",
    minutes: 15,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: 8,
    title: "Sketch the exhibit labels",
    category: "deep",
    minutes: 60,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: 9,
    title: "Repot the fig tree",
    category: "home",
    minutes: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: 10,
    title: "Read about tide tables",
    category: "learning",
    minutes: 45,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: 11,
    title: "Stretch",
    category: "health",
    minutes: 15,
    start: null,
    done: false,
    focused: 0,
  },
]

export const EXAMPLE_SESSIONS: ReadonlyArray<Session> = [
  { taskId: 1, start: at(7, 1) * 60, end: at(7, 44) * 60 },
  { taskId: 2, start: at(9, 2) * 60, end: at(9, 28) * 60 },
  { taskId: 3, start: at(10, 16) * 60, end: at(10, 40) * 60 },
]

const entry = (
  title: string,
  category: WeekEntry["category"],
  start: number,
  planned: number,
  focused: number,
  done = true,
): WeekEntry => ({ title, category, start, planned, focused, done })

const EXAMPLE_WEEK: ReadonlyArray<WeekDay> = [
  {
    name: "Monday",
    entries: [
      entry("Plan the week", "admin", at(8, 30), 30, 25),
      entry("Outline the grant", "deep", at(9, 30), 120, 105),
      entry("Swim", "health", at(12, 30), 45, 45),
      entry("Exhibit budget", "admin", at(14), 60, 40),
      entry("Portuguese verbs", "learning", at(17), 30, 0, false),
    ],
  },
  {
    name: "Tuesday",
    entries: [
      entry("Write the grant introduction", "deep", at(9), 120, 120),
      entry("Call the printer", "admin", at(11, 30), 15, 15),
      entry("Exhibit text, room one", "deep", at(13), 90, 80),
      entry("Portuguese lesson", "learning", at(16, 30), 45, 45),
      entry("Mend the coat", "home", at(19), 30, 30),
      entry("Stretch", "health", at(21), 15, 15),
    ],
  },
  {
    name: "Wednesday",
    entries: [
      entry("Museum meeting", "admin", at(9), 90, 60),
      entry("Exhibit text, room two", "deep", at(11), 90, 35, false),
      entry("Groceries", "home", at(17, 30), 45, 45),
      entry("Evening run", "health", at(19), 45, 0, false),
    ],
  },
  {
    name: "Thursday",
    entries: [
      entry("Exhibit text, room two", "deep", at(8, 30), 120, 115),
      entry("Floor plan corrections", "deep", at(11), 60, 60),
      entry("Invoices", "admin", at(13, 30), 45, 40),
      entry("Read on lunar cycles", "learning", at(15), 60, 55),
      entry("Run along the canal", "health", at(18), 45, 45),
    ],
  },
  {
    name: "Friday",
    entries: [
      entry("Grant figures", "deep", at(9), 90, 75),
      entry("Inbox to zero", "admin", at(11), 45, 45),
      entry("Loan letters", "admin", at(13), 60, 30, false),
      entry("Clean the kitchen", "home", at(17), 45, 45),
    ],
  },
  {
    name: "Saturday",
    entries: [
      entry("Long run", "health", at(9), 75, 70),
      entry("Fix the bike", "home", at(11), 60, 50),
      entry("Portuguese film", "learning", at(20), 105, 90),
    ],
  },
  {
    name: "Sunday",
    entries: [
      entry("Bake bread", "home", at(10), 60, 60),
      entry("Read on lunar cycles", "learning", at(15), 60, 25, false),
    ],
  },
]

/** Last week, summed up. */
export const EXAMPLE_REVIEW = reviewWeek(EXAMPLE_WEEK)
