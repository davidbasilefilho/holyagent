/**
 * The example content of Tide, shared by the five visions. Everything lives in memory: the day is a
 * fixed Sunday that begins at 10:20, so each vision opens on the same plan with the week behind it.
 */

/** Minutes since midnight. */
export type Minute = number

export type CategoryId = "work" | "admin" | "health" | "home" | "learning"

export const CATEGORIES: ReadonlyArray<{ readonly id: CategoryId; readonly name: string }> = [
  { id: "work", name: "Work" },
  { id: "admin", name: "Admin" },
  { id: "health", name: "Health" },
  { id: "home", name: "Home" },
  { id: "learning", name: "Learning" },
]

export const CATEGORY_NAME: Readonly<Record<CategoryId, string>> = {
  work: "Work",
  admin: "Admin",
  health: "Health",
  home: "Home",
  learning: "Learning",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, a multiple of {@link SLOT}. */
  readonly duration: number
  /** Where the task sits on the timeline, or null while it waits to be scheduled. */
  readonly start: Minute | null
  /** Seconds of focus so far. */
  readonly focused: number
  readonly done: boolean
}

/** The grid of the day: every task starts on a quarter of an hour. */
export const SLOT = 15
/** The hours the timeline shows. */
export const DAY_START: Minute = 6 * 60
export const DAY_END: Minute = 24 * 60
export const DAY_LENGTH = DAY_END - DAY_START
/** The hours that head the timeline: 6, 7, … 23. */
export const HOURS: ReadonlyArray<number> = Array.from({ length: 18 }, (_, index) => 6 + index)

/** The lengths a task can be given in the form, in minutes. */
export const DURATIONS = [15, 30, 45, 60, 90, 120] as const

export const TODAY = {
  weekday: "Sunday",
  short: "Sun",
  date: 18,
  month: "October",
  year: 2026,
  week: 42,
  weekSpan: "12 to 18 October",
} as const

/** The moment the example opens at, in seconds since midnight. */
export const OPENING_TIME = (10 * 60 + 20) * 60

const at = (clock: string): Minute => {
  const [hours = "0", minutes = "0"] = clock.split(":")
  return Number(hours) * 60 + Number(minutes)
}

const task = (
  id: string,
  title: string,
  category: CategoryId,
  duration: number,
  start: string | null,
  focusedMinutes = 0,
  done = false,
): Task => ({
  id,
  title,
  category,
  duration,
  start: start === null ? null : at(start),
  focused: focusedMinutes * 60,
  done,
})

export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  task("run", "Long run by the canal", "health", 60, "07:30", 58, true),
  task("meals", "Plan the week's meals", "home", 30, "09:00", 26, true),
  task("talk", "Draft the workshop talk", "work", 90, "10:00", 18),
  task("lunch", "Cook lunch with Noor", "home", 60, "12:30"),
  task("spanish", "Spanish lesson, unit 9", "learning", 45, "14:00"),
  task("receipts", "Sort last month's receipts", "admin", 45, "16:00"),
  task("agent", "Reply to the letting agent", "admin", 15, null),
  task("brakes", "Fix the bike's back brake", "home", 60, null),
  task("chapters", "Read two chapters", "learning", 45, null),
  task("newsletter", "Outline the newsletter", "work", 60, null),
  task("stretch", "Stretch and foam roll", "health", 30, null),
  task("dentist", "Book the dentist", "admin", 15, null),
]

/** A day of the week in review: what was planned for it and what came of it. */
export interface PastDay {
  readonly id: string
  readonly name: string
  readonly short: string
  readonly date: number
  readonly tasks: ReadonlyArray<Task>
}

/** Monday to Saturday. The seventh day is today, which the visions add from the live plan. */
export const PAST_DAYS: ReadonlyArray<PastDay> = [
  {
    id: "mon",
    name: "Monday",
    short: "Mon",
    date: 12,
    tasks: [
      task("mon-1", "Prepare the client review", "work", 90, "09:00", 86, true),
      task("mon-2", "Clear the inbox", "admin", 30, "11:00", 30, true),
      task("mon-3", "Write the project brief", "work", 60, "13:30", 52, true),
      task("mon-4", "Swim, 40 lengths", "health", 45, "18:00", 45, true),
      task("mon-5", "Spanish lesson, unit 6", "learning", 45, "20:00"),
    ],
  },
  {
    id: "tue",
    name: "Tuesday",
    short: "Tue",
    date: 13,
    tasks: [
      task("tue-1", "Sketch the new onboarding", "work", 120, "09:00", 118, true),
      task("tue-2", "Interview notes", "work", 60, "11:30", 60, true),
      task("tue-3", "Book the train to Leeds", "admin", 15, "13:00", 12, true),
      task("tue-4", "Pair on the prototype", "work", 90, "14:00", 84, true),
      task("tue-5", "Spanish lesson, unit 7", "learning", 45, "19:30", 41, true),
    ],
  },
  {
    id: "wed",
    name: "Wednesday",
    short: "Wed",
    date: 14,
    tasks: [
      task("wed-1", "Budget for the spring", "admin", 60, "09:30", 34),
      task("wed-2", "Prototype, second pass", "work", 90, "11:00", 48),
      task("wed-3", "Groceries for the week", "home", 45, "17:30", 45, true),
      task("wed-4", "Yoga at the studio", "health", 60, "19:00"),
    ],
  },
  {
    id: "thu",
    name: "Thursday",
    short: "Thu",
    date: 15,
    tasks: [
      task("thu-1", "Prototype, second pass", "work", 120, "09:00", 120, true),
      task("thu-2", "Usability test, two people", "work", 90, "13:00", 88, true),
      task("thu-3", "Submit the travel claim", "admin", 30, "15:00", 21, true),
      task("thu-4", "Run, five kilometres", "health", 30, "18:00", 29, true),
      task("thu-5", "Read the typography book", "learning", 45, "21:00", 32, true),
    ],
  },
  {
    id: "fri",
    name: "Friday",
    short: "Fri",
    date: 16,
    tasks: [
      task("fri-1", "Write up the test results", "work", 90, "09:00", 74, true),
      task("fri-2", "Weekly planning call", "work", 45, "11:00", 45, true),
      task("fri-3", "Pay the invoices", "admin", 30, "14:00", 18, true),
      task("fri-4", "Clean the kitchen", "home", 45, "17:00"),
    ],
  },
  {
    id: "sat",
    name: "Saturday",
    short: "Sat",
    date: 17,
    tasks: [
      task("sat-1", "Repaint the hallway", "home", 120, "10:00", 104, true),
      task("sat-2", "Spanish lesson, unit 8", "learning", 45, "15:00", 45, true),
      task("sat-3", "Climb with Jonas", "health", 90, "17:00"),
    ],
  },
]
