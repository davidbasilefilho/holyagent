/** The example content of Tide: the categories, today's tasks and the six days before today. */

export type CategoryId = "make" | "people" | "admin" | "learn" | "self"

export interface Category {
  readonly id: CategoryId
  readonly name: string
}

export const CATEGORIES: ReadonlyArray<Category> = [
  { id: "make", name: "Making" },
  { id: "people", name: "People" },
  { id: "admin", name: "Admin" },
  { id: "learn", name: "Learning" },
  { id: "self", name: "Myself" },
]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** The planned length in minutes, a multiple of 15. */
  readonly minutes: number
  /** The minute of the day it starts at, or null while it waits off the timeline. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus spent on it. */
  readonly focused: number
}

/** A stretch of focus on the timeline, in seconds since midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

export interface DayRecord {
  readonly id: string
  readonly weekday: string
  readonly short: string
  readonly date: number
  readonly tasks: ReadonlyArray<Task>
}

/**
 * The example day. It has its own clock, which starts here and runs from there, so the example is
 * the same whenever and wherever the page is opened.
 */
export const TODAY = {
  id: "today",
  weekday: "Thursday",
  short: "Thu",
  date: 15,
  month: "October",
  year: 2026,
} as const
export const CLOCK_START = (10 * 60 + 24) * 60

/** The hours every timeline shows, in minutes of the day. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60

const at = (time: string) => {
  const [hours = "0", minutes = "0"] = time.split(":")
  return Number(hours) * 60 + Number(minutes)
}

type Row = readonly [
  title: string,
  category: CategoryId,
  start: string | null,
  minutes: number,
  focusedMinutes: number,
  done: boolean,
]

const tasksOf = (day: string, rows: ReadonlyArray<Row>): ReadonlyArray<Task> =>
  rows.map(([title, category, start, minutes, focused, done], index) => ({
    id: `${day}-${index + 1}`,
    title,
    category,
    start: start === null ? null : at(start),
    minutes,
    focused: focused * 60,
    done,
  }))

export const TODAY_TASKS = tasksOf(TODAY.id, [
  ["Run by the river", "self", "07:00", 45, 45, true],
  ["Plan the budget", "admin", "08:30", 45, 38, true],
  ["Draft launch story", "make", "09:45", 90, 24, false],
  ["Call the venue", "people", "11:30", 30, 0, false],
  ["Lunch with Sana", "people", "12:30", 45, 0, false],
  ["Review onboarding", "make", "14:00", 75, 0, false],
  ["Swim", "self", "17:30", 45, 0, false],
  ["Reply to Theo", "people", null, 15, 0, false],
  ["Sketch the poster", "make", null, 60, 0, false],
  ["Read statistics", "learn", null, 45, 0, false],
  ["Book train tickets", "admin", null, 15, 0, false],
  ["Prepare Friday demo", "make", null, 75, 0, false],
  ["Water the plants", "self", null, 30, 0, false],
])

const session = (index: number, from: string, to: string): Session => ({
  taskId: `${TODAY.id}-${index}`,
  from: at(from) * 60,
  to: at(to) * 60,
})

export const TODAY_SESSIONS: ReadonlyArray<Session> = [
  session(1, "07:00", "07:45"),
  session(2, "08:35", "09:13"),
  session(3, "09:52", "10:16"),
]

const day = (id: string, weekday: string, date: number, rows: ReadonlyArray<Row>): DayRecord => ({
  id,
  weekday,
  short: weekday.slice(0, 3),
  date,
  tasks: tasksOf(id, rows),
})

/** The six days before today, oldest first; today is the seventh and comes from the planner. */
export const PAST_DAYS: ReadonlyArray<DayRecord> = [
  day("fri", "Friday", 9, [
    ["Stretch", "self", "07:00", 30, 30, true],
    ["Storyboard the film", "make", "08:45", 120, 112, true],
    ["Team check-in", "people", "11:15", 30, 30, true],
    ["Send invoices", "admin", "13:00", 45, 40, true],
    ["Edit the interview", "make", "14:15", 90, 71, true],
    ["Spanish lesson", "learn", "17:00", 45, 0, false],
  ]),
  day("sat", "Saturday", 10, [
    ["Market and cooking", "self", "09:30", 90, 80, true],
    ["Fix the bike", "self", "14:00", 60, 60, true],
    ["Read statistics", "learn", "16:30", 45, 22, false],
  ]),
  day("sun", "Sunday", 11, [
    ["Long run", "self", "08:30", 90, 90, true],
    ["Call Grandma", "people", "12:00", 30, 30, true],
    ["Plan the week", "admin", "18:00", 30, 26, true],
  ]),
  day("mon", "Monday", 12, [
    ["Write the brief", "make", "08:30", 90, 84, true],
    ["Planning meeting", "people", "10:30", 60, 60, true],
    ["Clear the inbox", "admin", "13:00", 45, 31, true],
    ["Prototype the form", "make", "14:00", 120, 96, true],
    ["Statistics course", "learn", "16:30", 60, 45, true],
    ["Swim", "self", "18:00", 45, 0, false],
  ]),
  day("tue", "Tuesday", 13, [
    ["Prototype the form", "make", "08:15", 150, 141, true],
    ["Interview Ana", "people", "11:15", 45, 45, true],
    ["Tidy the notes", "admin", "13:00", 30, 28, true],
    ["Poster references", "make", "13:45", 75, 66, true],
    ["Statistics course", "learn", "15:30", 60, 57, true],
    ["Climbing", "self", "18:00", 90, 90, true],
  ]),
  day("wed", "Wednesday", 14, [
    ["Dentist", "self", "08:30", 45, 45, true],
    ["Write test plan", "make", "10:00", 90, 48, false],
    ["Coffee with Ilya", "people", "12:00", 45, 45, true],
    ["Travel expenses", "admin", "14:00", 45, 17, false],
    ["Outline the talk", "make", "15:15", 60, 41, true],
  ]),
]
