/** The example content every vision shares: the categories, today's tasks and last week. */

/** The timeline runs from six in the morning to midnight, in minutes since midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60

/** Tasks are placed on the quarter hour. */
export const SLOT = 15

/** The example day opens at 10:24, in seconds since midnight. */
export const OPENING_TIME = (10 * 60 + 24) * 60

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
  /** How long the task is planned to take, in minutes. */
  readonly minutes: number
  /** When it starts, in minutes since midnight, or null while it waits to be scheduled. */
  readonly start: number | null
  /** How long it has been focused on, in seconds. */
  readonly focused: number
  readonly done: boolean
}

const task = (
  id: string,
  title: string,
  category: CategoryId,
  minutes: number,
  start: number | null = null,
  focusedMinutes = 0,
  done = false,
): Task => ({ id, title, category, minutes, start, focused: focusedMinutes * 60, done })

export const TODAY_TASKS: ReadonlyArray<Task> = [
  task("t1", "Stretch and make coffee", "health", 30, 7 * 60, 30, true),
  task("t2", "Reply to Ines about the lease", "admin", 30, 8 * 60 + 30, 24, true),
  task("t3", "Stand-up with the harbour team", "meet", 30, 9 * 60 + 15, 30, true),
  task("t4", "Draft the harbour report", "deep", 90, 10 * 60, 22),
  task("t5", "Lunch with Mara", "health", 60, 12 * 60 + 30),
  task("t6", "Review the survey results", "deep", 75, 14 * 60),
  task("t7", "Call the dentist", "admin", 15, 15 * 60 + 45),
  task("t8", "Swim at the lido", "health", 45, 17 * 60 + 30),
  task("t9", "Sketch the poster idea", "deep", 60),
  task("t10", "Sort the travel receipts", "admin", 30),
  task("t11", "Plan the kick-off with Tom", "meet", 45),
  task("t12", "Water the balcony plants", "home", 15),
  task("t13", "Fix the hallway shelf", "home", 90),
]

/** A task of last week: where it was planned, how long it was focused and whether it got done. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  /** Minutes focused. */
  readonly focused: number
  readonly done: boolean
}

const past = (
  title: string,
  category: CategoryId,
  start: number,
  minutes: number,
  focused: number,
  done = true,
): PastTask => ({ title, category, start: start * 60, minutes, focused, done })

/** Last week, Monday to Sunday. */
const PAST_WEEK: ReadonlyArray<ReadonlyArray<PastTask>> = [
  [
    past("Plan the week", "admin", 8.5, 30, 30),
    past("Outline the harbour report", "deep", 9.5, 90, 75),
    past("Catch-up with Tom", "meet", 11.5, 30, 30),
    past("Code the survey answers", "deep", 14, 120, 90, false),
    past("Swim at the lido", "health", 17.5, 45, 45),
  ],
  [
    past("Code the survey answers", "deep", 9, 120, 120),
    past("Stand-up with the harbour team", "meet", 11.25, 30, 30),
    past("Lunch walk", "health", 12.5, 30, 30),
    past("Draw the tide charts", "deep", 14, 90, 80),
    past("Book the train to Porto", "admin", 16, 30, 20),
    past("Cook for Ines", "home", 18.5, 60, 60),
  ],
  [
    past("Budget review", "meet", 9, 60, 60),
    past("Answer the supplier emails", "admin", 10.25, 45, 30),
    past("Write the methods section", "deep", 13, 120, 45, false),
    past("Dentist forms", "admin", 15.5, 15, 0, false),
    past("Yoga", "health", 18, 60, 60),
  ],
  [
    past("Write the methods section", "deep", 8.5, 120, 120),
    past("Interview the harbour master", "meet", 11, 60, 60),
    past("Type up the interview", "deep", 13.5, 60, 55),
    past("Invoice the museum", "admin", 15, 30, 25),
    past("Repot the olive tree", "home", 17, 30, 30),
    past("Evening run", "health", 18.5, 45, 40),
  ],
  [
    past("Edit the first half", "deep", 9, 90, 70),
    past("Team lunch", "meet", 12, 60, 60),
    past("File the week's papers", "admin", 14, 30, 15, false),
    past("Swim at the lido", "health", 16.5, 45, 45),
  ],
  [
    past("Market and groceries", "home", 9.5, 60, 60),
    past("Long walk by the sea", "health", 11.5, 90, 90),
    past("Mend the bicycle", "home", 15, 60, 20, false),
  ],
  [past("Clean the kitchen", "home", 10, 45, 45), past("Read the pilot guide", "deep", 16, 60, 35)],
]

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

export interface DateParts {
  readonly weekday: string
  readonly day: number
  readonly month: string
  readonly year: number
}

/** The parts of a `YYYY-MM-DD` date, `offset` days later. Read as UTC so no time zone moves it. */
export const datePartsOf = (isoDate: string, offset = 0): DateParts => {
  const date = new Date(`${isoDate}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return {
    weekday: WEEKDAYS[date.getUTCDay()] ?? "",
    day: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()] ?? "",
    year: date.getUTCFullYear(),
  }
}

export interface PastDay {
  readonly date: DateParts
  readonly tasks: ReadonlyArray<PastTask>
  /** Minutes. */
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

/** Last week as seven days, dated Monday to Sunday of the week before `isoDate`. */
export const lastWeek = (isoDate: string): ReadonlyArray<PastDay> => {
  const weekday = (new Date(`${isoDate}T12:00:00Z`).getUTCDay() + 6) % 7
  return PAST_WEEK.map((tasks, index) => ({
    date: datePartsOf(isoDate, index - weekday - 7),
    tasks,
    planned: sum(tasks.map(({ minutes }) => minutes)),
    focused: sum(tasks.map(({ focused }) => focused)),
    done: tasks.filter(({ done }) => done).length,
  }))
}

/** The totals of a week, and its focus by category from most to least. */
export const weekTotals = (days: ReadonlyArray<PastDay>) => {
  const tasks = days.flatMap((day) => day.tasks)
  const best = days.reduce<PastDay | undefined>(
    (top, day) => (top === undefined || day.focused > top.focused ? day : top),
    undefined,
  )
  return {
    planned: sum(days.map((day) => day.planned)),
    focused: sum(days.map((day) => day.focused)),
    done: sum(days.map((day) => day.done)),
    tasks: tasks.length,
    best,
    categories: CATEGORY_IDS.map((id) => ({
      id,
      focused: sum(tasks.filter(({ category }) => category === id).map(({ focused }) => focused)),
    })).toSorted((a, b) => b.focused - a.focused),
  }
}
