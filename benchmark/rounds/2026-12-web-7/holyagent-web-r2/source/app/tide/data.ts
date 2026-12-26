/** The example content every vision shares: one made-up Thursday, its tasks and the week behind it. */

export type CategoryId = "work" | "admin" | "study" | "health" | "home"

export const CATEGORY_IDS: ReadonlyArray<CategoryId> = ["work", "admin", "study", "health", "home"]

export const CATEGORY_NAMES: Readonly<Record<CategoryId, string>> = {
  work: "Deep work",
  admin: "Admin",
  study: "Study",
  health: "Health",
  home: "Home",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, a multiple of {@link SLOT}. */
  readonly minutes: number
  /** Minute of the day it starts at, or null while it waits to be scheduled. */
  readonly start: number | null
  /** Seconds of focus spent on it so far. */
  readonly focused: number
  readonly done: boolean
}

/** What a person fills in for a task; the rest of {@link Task} is kept by the store. */
export type Draft = Pick<Task, "title" | "category" | "minutes" | "start">

/** The first and last minute the timeline shows: 06:00 to 23:00. */
export const DAY_START = 6 * 60
export const DAY_END = 23 * 60
export const DAY_MINUTES = DAY_END - DAY_START

/** The grid tasks snap to, in minutes. */
export const SLOT = 15
export const MAX_MINUTES = 240

/** The hours of the timeline, the closing one included. */
export const HOURS: ReadonlyArray<number> = Array.from(
  { length: DAY_MINUTES / 60 + 1 },
  (_, index) => DAY_START / 60 + index,
)

/**
 * The example day. The date and the time the clock starts at are fixed, so the static page and the
 * browser agree and the example tasks always make sense around "now". The clock runs from there.
 */
export const TODAY = { weekday: "Thursday", short: "Thu", date: 14, month: "May" } as const
export const CLOCK_START = (10 * 60 + 12) * 60

const task = (
  id: string,
  title: string,
  category: CategoryId,
  minutes: number,
  start: number | null,
  focusedMinutes = 0,
  done = false,
): Task => ({ id, title, category, minutes, start, focused: focusedMinutes * 60, done })

const at = (hour: number, minute = 0) => hour * 60 + minute

export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  task("stretch", "Stretch and walk", "health", 30, at(7, 30), 30, true),
  task("landlord", "Reply to the landlord", "admin", 30, at(8, 30), 25, true),
  task("grant", "Draft the grant proposal", "work", 90, at(9, 30), 34),
  task("lunch", "Lunch with Noor", "home", 60, at(12, 30)),
  task("spanish", "Spanish lesson 14", "study", 45, at(14)),
  task("invoices", "Review April invoices", "admin", 45, at(15, 30)),
  task("swim", "Swim", "health", 60, at(18)),
  task("workshop", "Outline Monday's workshop", "work", 60, null),
  task("history", "Read chapter 4 of the history book", "study", 45, null),
  task("herbs", "Repot the balcony herbs", "home", 30, null),
  task("dentist", "Book the dentist", "admin", 15, null),
  task("dinners", "Plan the week's dinners", "home", 30, null),
]

export interface WeekDay {
  readonly id: string
  readonly name: string
  readonly short: string
  readonly date: number
  readonly tasks: ReadonlyArray<Task>
}

const day = (
  short: string,
  name: string,
  date: number,
  entries: ReadonlyArray<
    readonly [string, CategoryId, start: number, minutes: number, focused: number, done: boolean]
  >,
): WeekDay => ({
  id: short.toLowerCase(),
  name,
  short,
  date,
  tasks: entries.map(([title, category, start, minutes, focused, done], index) =>
    task(`${short.toLowerCase()}-${index}`, title, category, minutes, start, focused, done),
  ),
})

/** The six days before today; today itself comes from the live tasks. */
const PAST_DAYS: ReadonlyArray<WeekDay> = [
  day("Fri", "Friday", 8, [
    ["Morning run", "health", at(7), 45, 45, true],
    ["Write the April report", "work", at(9), 120, 105, true],
    ["Answer the backlog of mail", "admin", at(11, 30), 45, 40, true],
    ["Spanish lesson 11", "study", at(14), 45, 45, true],
    ["Check the report figures", "work", at(15, 30), 60, 35, false],
    ["Clean the kitchen", "home", at(18, 30), 30, 30, true],
  ]),
  day("Sat", "Saturday", 9, [
    ["Market and groceries", "home", at(10), 60, 60, true],
    ["Fix the bike light", "home", at(12), 30, 30, true],
    ["Swim", "health", at(16), 60, 55, true],
  ]),
  day("Sun", "Sunday", 10, [
    ["Read chapter 3 of the history book", "study", at(10, 30), 60, 60, true],
    ["Call Dad", "home", at(13), 30, 30, true],
    ["Long walk by the canal", "health", at(15), 90, 60, true],
    ["Sort the winter clothes", "home", at(18), 45, 0, false],
  ]),
  day("Mon", "Monday", 11, [
    ["Stretch and walk", "health", at(7, 30), 30, 30, true],
    ["Plan the week", "admin", at(8, 30), 30, 30, true],
    ["Collect sources for the grant", "work", at(9, 30), 120, 115, true],
    ["Budget table for the grant", "work", at(13), 90, 60, false],
    ["Spanish lesson 12", "study", at(15), 45, 40, true],
    ["Laundry", "home", at(18), 30, 30, true],
    ["Send the travel receipts", "admin", at(19), 15, 15, true],
  ]),
  day("Tue", "Tuesday", 12, [
    ["Morning run", "health", at(7), 45, 40, true],
    ["Grant outline, first pass", "work", at(9), 150, 145, true],
    ["Team call", "admin", at(12), 45, 45, true],
    ["Budget table for the grant", "work", at(14), 90, 85, true],
    ["Review flash cards", "study", at(16), 30, 30, true],
    ["Cook for two days", "home", at(18, 30), 60, 60, true],
  ]),
  day("Wed", "Wednesday", 13, [
    ["Stretch and walk", "health", at(7, 30), 30, 0, false],
    ["Interview with the archive", "work", at(10), 60, 60, true],
    ["Type up the interview", "work", at(11, 15), 90, 50, false],
    ["Spanish lesson 13", "study", at(14), 45, 45, true],
    ["Pay the electricity bill", "admin", at(15), 15, 10, true],
    ["Evening swim", "health", at(18), 60, 0, false],
  ]),
]

/** The past seven days, ending with today as it stands. */
export const weekOf = (tasks: ReadonlyArray<Task>): ReadonlyArray<WeekDay> => [
  ...PAST_DAYS,
  {
    id: "today",
    name: TODAY.weekday,
    short: TODAY.short,
    date: TODAY.date,
    tasks: scheduledOf(tasks),
  },
]

export const WEEK_RANGE = "8 to 14 May"

/** The tasks that sit on the timeline, in order of time. */
export const scheduledOf = (tasks: ReadonlyArray<Task>) =>
  tasks
    .filter((entry): entry is Task & { readonly start: number } => entry.start !== null)
    .toSorted((a, b) => a.start - b.start)

/** The tasks still waiting to be scheduled, open ones first. */
export const waitingOf = (tasks: ReadonlyArray<Task>) =>
  tasks.filter((entry) => entry.start === null).toSorted((a, b) => Number(a.done) - Number(b.done))

export interface Summary {
  /** Planned minutes. */
  readonly planned: number
  /** Focused minutes, whole. */
  readonly focused: number
  readonly done: number
  readonly count: number
  /** Focused as a share of planned, 0 to 1. */
  readonly share: number
}

/** The planned and focused time and the finished tasks of a set of tasks. */
export const summarize = (tasks: ReadonlyArray<Task>): Summary => {
  const planned = tasks.reduce((sum, entry) => sum + entry.minutes, 0)
  const focused = Math.floor(tasks.reduce((sum, entry) => sum + entry.focused, 0) / 60)
  return {
    planned,
    focused,
    done: tasks.filter((entry) => entry.done).length,
    count: tasks.length,
    share: planned === 0 ? 0 : Math.min(1, focused / planned),
  }
}

/** Focused minutes per category, most first. */
export const focusByCategory = (tasks: ReadonlyArray<Task>) =>
  CATEGORY_IDS.map((id) => ({
    id,
    minutes: summarize(tasks.filter((entry) => entry.category === id)).focused,
  })).toSorted((a, b) => b.minutes - a.minutes)
