// The example content every vision shows: today's tasks, the focus already logged, and last week.
// Nothing here is fetched or stored; the app keeps its changes in memory (see `planner.ts`).

export const CATEGORIES = ["writing", "meetings", "admin", "health", "home"] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_NAME: Readonly<Record<Category, string>> = {
  writing: "Writing",
  meetings: "Meetings",
  admin: "Admin",
  health: "Health",
  home: "Home",
}

export interface Task {
  readonly id: string
  /** A short number to tell tasks apart where a name does not fit. */
  readonly code: number
  readonly title: string
  readonly category: Category
  /** The planned length, a multiple of {@link STEP}. */
  readonly minutes: number
  /** Minutes after midnight, or null while the task waits. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus logged on the task. */
  readonly focused: number
}

/** A stretch of focus on the day, in seconds after midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** The grid tasks snap to, in minutes. */
export const STEP = 15
export const DAY_START = 6 * 60
export const DAY_END = 23 * 60
export const MAX_MINUTES = 240

const at = (hours: number, minutes = 0) => hours * 60 + minutes

/**
 * The example day opens at 10:42, in the middle of a task, whatever the real time is: that way
 * there is a past, a present and a future to look at. From there the clock runs in real time.
 */
export const OPENING_TIME = at(10, 42) * 60

const task = (
  code: number,
  title: string,
  category: Category,
  minutes: number,
  start: number | null = null,
  focusedMinutes = 0,
  done = false,
): Task => ({
  id: `task-${code}`,
  code,
  title,
  category,
  minutes,
  start,
  focused: focusedMinutes * 60,
  done,
})

export const TASKS: ReadonlyArray<Task> = [
  task(1, "Morning run", "health", 45, at(7), 42, true),
  task(2, "Outline chapter two", "writing", 60, at(8, 30), 60, true),
  task(3, "Call Ines about the cover", "meetings", 30, at(9, 45), 28, true),
  task(4, "Edit chapter one", "writing", 90, at(10, 30), 12),
  task(5, "Lunch with Tomas", "meetings", 60, at(13)),
  task(6, "Reply to the printer", "admin", 45, at(14, 30)),
  task(7, "Book the train to Porto", "admin", 15, at(15, 30)),
  task(8, "Cook dinner", "home", 60, at(18, 30)),
  task(9, "Read two sample chapters", "writing", 60),
  task(10, "Pay the studio invoice", "admin", 15),
  task(11, "Stretch and mobility", "health", 30),
  task(12, "Prepare Friday’s meeting", "meetings", 45),
  task(13, "Water the plants", "home", 15),
]

export const SESSIONS: ReadonlyArray<Session> = [
  { taskId: "task-1", from: at(7, 2) * 60, to: at(7, 44) * 60 },
  { taskId: "task-2", from: at(8, 30) * 60, to: at(9, 30) * 60 },
  { taskId: "task-3", from: at(9, 46) * 60, to: at(10, 14) * 60 },
  { taskId: "task-4", from: at(10, 30) * 60, to: at(10, 42) * 60 },
]

/** A task of a past day: when it was planned, for how long, and the minutes focused on it. */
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

/** What each weekday looked like last time round, Sunday first as `Date#getDay` counts. */
const PAST_BY_WEEKDAY: ReadonlyArray<ReadonlyArray<PastTask>> = [
  [
    past("Long walk by the river", "health", at(9, 30), 90, 90),
    past("Batch cook for the week", "home", at(12), 90, 75),
    past("Read the submissions", "writing", at(16), 60, 20, false),
  ],
  [
    past("Plan the week", "admin", at(8, 30), 30, 30),
    past("Draft the introduction", "writing", at(9, 15), 120, 105),
    past("Editorial meeting", "meetings", at(11, 30), 60, 60),
    past("Sort the contracts", "admin", at(14), 60, 40),
    past("Yoga class", "health", at(18), 60, 60),
  ],
  [
    past("Swim", "health", at(7), 45, 45),
    past("Rewrite scene four", "writing", at(9), 150, 150),
    past("Coffee with the agent", "meetings", at(12), 45, 45),
    past("Fact-check chapter one", "writing", at(14), 90, 80),
    past("Answer reader letters", "admin", at(16), 45, 30),
    past("Fix the kitchen shelf", "home", at(18, 30), 45, 0, false),
  ],
  [
    past("Dentist", "health", at(8, 30), 45, 45),
    past("Cut chapter one", "writing", at(10), 120, 65),
    past("Call the printer", "meetings", at(13, 30), 30, 25),
    past("Update the budget", "admin", at(14, 30), 60, 0, false),
    past("Laundry", "home", at(18), 45, 30),
  ],
  [
    past("Morning run", "health", at(7), 45, 40),
    past("Draft chapter two", "writing", at(8, 30), 180, 165),
    past("Review cover sketches", "meetings", at(13), 60, 60),
    past("Send the invoices", "admin", at(15), 30, 30),
    past("Write the newsletter", "writing", at(16), 75, 60),
  ],
  [
    past("Catch up on email", "admin", at(9), 45, 45),
    past("Polish the synopsis", "writing", at(10), 90, 85),
    past("Lunch with the editor", "meetings", at(12, 30), 75, 75),
    past("Climbing", "health", at(17), 90, 90),
  ],
  [
    past("Market and groceries", "home", at(9), 60, 55),
    past("Free writing", "writing", at(11), 60, 45),
    past("Repot the olive tree", "home", at(15), 45, 0, false),
  ],
]

export interface PastDay {
  /** The date as `YYYY-MM-DD`. */
  readonly key: string
  readonly weekday: string
  readonly short: string
  readonly date: string
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

/** The day of the build, which a page shows until it runs in a browser and knows today. */
export const buildDay = () => new Date().toISOString().slice(0, 10)

/** The day as a date at noon, so no time zone or clock change moves it to its neighbour. */
export const dateOf = (day: string) => new Date(`${day}T12:00:00`)

const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", options).format(date)

/** The parts of a day's date the headings use. */
export const dateParts = (day: string) => {
  const date = dateOf(day)
  return {
    weekday: format(date, { weekday: "long" }),
    short: format(date, { weekday: "short" }),
    day: format(date, { day: "numeric" }),
    month: format(date, { month: "long" }),
    monthShort: format(date, { month: "short" }).slice(0, 3),
    year: format(date, { year: "numeric" }),
  }
}

/** The seven days before `today`, oldest first. */
export const pastWeek = (today: string): ReadonlyArray<PastDay> =>
  [7, 6, 5, 4, 3, 2, 1].map((ago) => {
    const date = dateOf(today)
    date.setDate(date.getDate() - ago)
    const tasks = PAST_BY_WEEKDAY[date.getDay()] ?? []
    return {
      key: `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`,
      weekday: format(date, { weekday: "long" }),
      short: format(date, { weekday: "short" }),
      date: format(date, { day: "numeric", month: "short" }),
      tasks,
      planned: sum(tasks.map((entry) => entry.minutes)),
      focused: sum(tasks.map((entry) => entry.focused)),
      done: tasks.filter((entry) => entry.done).length,
    }
  })

/** The week's totals and where its focus went, largest first. */
export const weekSummary = (days: ReadonlyArray<PastDay>) => {
  const tasks = days.flatMap((day) => day.tasks)
  return {
    planned: sum(days.map((day) => day.planned)),
    focused: sum(days.map((day) => day.focused)),
    done: sum(days.map((day) => day.done)),
    tasks: tasks.length,
    best: days.reduce<PastDay | undefined>(
      (best, day) => (best === undefined || day.focused > best.focused ? day : best),
      undefined,
    ),
    categories: CATEGORIES.map((category) => ({
      category,
      focused: sum(tasks.filter((entry) => entry.category === category).map((e) => e.focused)),
    })).toSorted((a, b) => b.focused - a.focused),
  }
}
