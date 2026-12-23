/** The example content every vision shows: one day, a list of waiting tasks and the week before. */

export type CategoryId = "deep" | "meet" | "admin" | "health" | "home"

export const CATEGORIES: Readonly<Record<CategoryId, string>> = {
  deep: "Deep work",
  meet: "Meetings",
  admin: "Admin",
  health: "Health",
  home: "Home",
}

export const CATEGORY_IDS: ReadonlyArray<CategoryId> = ["deep", "meet", "admin", "health", "home"]

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, a multiple of {@link SLOT}. */
  readonly duration: number
  /** Minutes after midnight, or null while the task waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus spent on the task so far. */
  readonly focused: number
}

/** The part of the day that can be planned, in minutes after midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 23 * 60
export const DAY_LENGTH = DAY_END - DAY_START

/** Tasks start and last in steps of this many minutes. */
export const SLOT = 15

export const HOURS: ReadonlyArray<number> = Array.from(
  { length: DAY_LENGTH / 60 },
  (_, index) => DAY_START + index * 60,
)

/** The example day. It is fixed, so the static page and the running app agree on it. */
export const TODAY = {
  weekday: "Thursday",
  short: "Thu",
  day: 14,
  month: "May",
  year: 2026,
  iso: "2026-05-14",
} as const

/** The time the example day is opened at, in seconds after midnight; it runs on from there. */
export const OPENED_AT = (10 * 60 + 40) * 60

const task = (
  id: string,
  title: string,
  category: CategoryId,
  duration: number,
  start: number | null,
  focusedMinutes = 0,
  done = false,
): Task => ({ id, title, category, duration, start, done, focused: focusedMinutes * 60 })

const at = (hour: number, minute = 0) => hour * 60 + minute

export const TASKS: ReadonlyArray<Task> = [
  task("run", "Morning run by the canal", "health", 30, at(7), 30, true),
  task("outline", "Outline the quarterly review", "deep", 60, at(8, 15), 52, true),
  task("standup", "Exhibition team stand-up", "meet", 30, at(9, 30), 28, true),
  task("guide", "Draft the museum audio guide", "deep", 90, at(10, 15), 19),
  task("lunch", "Lunch with Ines", "home", 45, at(12, 30)),
  task("print", "Call with the print shop", "meet", 30, at(14)),
  task("invoices", "Pay the studio invoices", "admin", 45, at(16)),
  task("climb", "Climbing with Jonas", "health", 75, at(18, 30)),
  task("poster", "Sketch the poster", "deep", 90, null),
  task("gallery", "Answer the gallery’s questions", "admin", 30, null),
  task("labels", "Review Tom’s wall labels", "deep", 60, null),
  task("brake", "Fix the rear brake", "home", 45, null),
  task("train", "Book the train to Lyon", "admin", 15, null),
  task("stretch", "Stretch", "health", 15, null),
]

export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly planned: number
  /** Minutes of focus, at most the planned length. */
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly weekday: string
  readonly short: string
  readonly day: number
  readonly tasks: ReadonlyArray<PastTask>
}

const past = (
  start: number,
  title: string,
  category: CategoryId,
  planned: number,
  focused: number,
  done = true,
): PastTask => ({ start, title, category, planned, focused, done })

export const WEEK_LABEL = "4–10 May"

export const WEEK: ReadonlyArray<PastDay> = [
  {
    weekday: "Monday",
    short: "Mon",
    day: 4,
    tasks: [
      past(at(8, 30), "Plan the week", "admin", 30, 30),
      past(at(9, 30), "Exhibition team stand-up", "meet", 30, 30),
      past(at(10, 15), "Write the room texts", "deep", 120, 100),
      past(at(14), "Visit the lighting studio", "meet", 90, 75),
      past(at(18), "Swim", "health", 45, 45),
    ],
  },
  {
    weekday: "Tuesday",
    short: "Tue",
    day: 5,
    tasks: [
      past(at(8, 30), "Floor plan, second draft", "deep", 120, 120),
      past(at(11), "Loan agreements", "admin", 60, 45),
      past(at(13, 30), "Floor plan, final draft", "deep", 90, 90),
      past(at(15, 30), "Call the insurer", "admin", 30, 30),
      past(at(17), "Run", "health", 45, 40),
      past(at(20), "Fix the kitchen lamp", "home", 30, 0, false),
    ],
  },
  {
    weekday: "Wednesday",
    short: "Wed",
    day: 6,
    tasks: [
      past(at(9), "Budget meeting", "meet", 90, 75),
      past(at(11), "Room texts, corrections", "deep", 90, 40, false),
      past(at(14), "Interview an assistant", "meet", 60, 60),
      past(at(16), "Sort the image rights", "admin", 60, 15, false),
    ],
  },
  {
    weekday: "Thursday",
    short: "Thu",
    day: 7,
    tasks: [
      past(at(8, 30), "Audio guide script", "deep", 150, 135),
      past(at(11, 30), "Stand-up", "meet", 30, 30),
      past(at(13, 30), "Audio guide script, part two", "deep", 90, 80),
      past(at(15, 30), "Order the display cases", "admin", 45, 45),
      past(at(17, 30), "Climbing with Jonas", "health", 75, 75),
      past(at(20), "Cook for Friday", "home", 45, 40),
    ],
  },
  {
    weekday: "Friday",
    short: "Fri",
    day: 8,
    tasks: [
      past(at(9), "Poster ideas", "deep", 90, 60),
      past(at(11), "Review with the director", "meet", 60, 60),
      past(at(14), "Send the press list", "admin", 45, 30),
      past(at(16), "Newsletter draft", "deep", 60, 20, false),
    ],
  },
  {
    weekday: "Saturday",
    short: "Sat",
    day: 9,
    tasks: [
      past(at(9, 30), "Long run", "health", 60, 60),
      past(at(11), "Repot the tomatoes", "home", 45, 45),
      past(at(15), "Sketchbook hour", "deep", 60, 25, false),
    ],
  },
  {
    weekday: "Sunday",
    short: "Sun",
    day: 10,
    tasks: [past(at(10), "Clean the flat", "home", 60, 50), past(at(17), "Yoga", "health", 45, 45)],
  },
]

export interface Totals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
}

/** The planned and focused minutes, and the tasks done, of a list of past tasks. */
export const totalsOf = (tasks: ReadonlyArray<PastTask>): Totals => ({
  planned: tasks.reduce((sum, entry) => sum + entry.planned, 0),
  focused: tasks.reduce((sum, entry) => sum + entry.focused, 0),
  done: tasks.filter((entry) => entry.done).length,
  count: tasks.length,
})

export const DAYS = WEEK.map((day) => ({ ...day, totals: totalsOf(day.tasks) }))
export type ReviewedDay = (typeof DAYS)[number]

export const WEEK_TOTALS = totalsOf(WEEK.flatMap((day) => day.tasks))

/** The day of the week with the most focused time. */
export const BEST_DAY = DAYS.reduce((best, day) =>
  day.totals.focused > best.totals.focused ? day : best,
)

/** Focused minutes by category over the week, the most first. */
export const WEEK_CATEGORIES = CATEGORY_IDS.map((id) => ({
  id,
  name: CATEGORIES[id],
  focused: totalsOf(WEEK.flatMap((day) => day.tasks).filter((entry) => entry.category === id))
    .focused,
})).toSorted((a, b) => b.focused - a.focused)
