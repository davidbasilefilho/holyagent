/** The example content every vision shares: the categories, the tasks of the day and last week. */

export const CATEGORY_IDS = ["work", "admin", "people", "health", "home"] as const

export type CategoryId = (typeof CATEGORY_IDS)[number]

export const CATEGORY_NAMES: Readonly<Record<CategoryId, string>> = {
  work: "Deep work",
  admin: "Admin",
  people: "People",
  health: "Health",
  home: "Home",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** The planned length, a multiple of {@link SLOT}. */
  readonly minutes: number
  /** Minutes from midnight, or null while the task waits unscheduled. */
  readonly start: number | null
  readonly done: boolean
}

/** A stretch of focus on one task, in seconds from midnight; `to` is null while it runs. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number | null
}

/** Tasks start and end on quarter hours. */
export const SLOT = 15
/** The planner's day runs from 06:00 to midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
/** The longest task the form accepts. */
export const MAX_MINUTES = 240

/**
 * The example day opens at 10:24 whatever the real time is, so its past, present and future all
 * have something in them. From there the clock runs at the pace of a real one.
 */
export const EXAMPLE_NOW = (10 * 60 + 24) * 60

const at = (hours: number, minutes = 0) => hours * 60 + minutes

export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  { id: "run", title: "Morning run", category: "health", minutes: 30, start: at(7), done: true },
  {
    id: "post",
    title: "Answer the post",
    category: "admin",
    minutes: 30,
    start: at(8, 30),
    done: true,
  },
  {
    id: "standup",
    title: "Team stand-up",
    category: "people",
    minutes: 15,
    start: at(9, 15),
    done: true,
  },
  {
    id: "guide",
    title: "Draft the museum audio guide",
    category: "work",
    minutes: 90,
    start: at(9, 45),
    done: false,
  },
  {
    id: "labels",
    title: "Call Amina about the labels",
    category: "people",
    minutes: 30,
    start: at(11, 30),
    done: false,
  },
  {
    id: "chapter",
    title: "Edit chapter three",
    category: "work",
    minutes: 75,
    start: at(13, 30),
    done: false,
  },
  {
    id: "dentist",
    title: "Dentist check-up",
    category: "health",
    minutes: 45,
    start: at(15, 30),
    done: false,
  },
  {
    id: "soup",
    title: "Cook lentil soup",
    category: "home",
    minutes: 45,
    start: at(18),
    done: false,
  },
  {
    id: "train",
    title: "Book the train to Ghent",
    category: "admin",
    minutes: 15,
    start: null,
    done: false,
  },
  {
    id: "report",
    title: "Read the lighting report",
    category: "work",
    minutes: 60,
    start: null,
    done: false,
  },
  {
    id: "jonas",
    title: "Write back to Jonas",
    category: "people",
    minutes: 30,
    start: null,
    done: false,
  },
  {
    id: "plants",
    title: "Water the balcony plants",
    category: "home",
    minutes: 15,
    start: null,
    done: false,
  },
  {
    id: "stretch",
    title: "Stretch and breathe",
    category: "health",
    minutes: 30,
    start: null,
    done: false,
  },
  {
    id: "bike",
    title: "Fix the bike light",
    category: "home",
    minutes: 45,
    start: null,
    done: false,
  },
]

export const EXAMPLE_SESSIONS: ReadonlyArray<Session> = [
  { taskId: "run", from: at(7) * 60, to: at(7, 30) * 60 },
  { taskId: "post", from: at(8, 32) * 60, to: at(8, 58) * 60 },
  { taskId: "standup", from: at(9, 15) * 60, to: at(9, 30) * 60 },
  { taskId: "guide", from: at(9, 46) * 60, to: at(10, 18) * 60 + 20 },
]

export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  /** Minutes of focus the task got. */
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly name: string
  readonly short: string
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

type PastRow = readonly [
  start: number,
  minutes: number,
  category: CategoryId,
  title: string,
  focused: number,
]

/** A task of last week counts as done when most of its planned time was focused. */
const pastDay = (name: string, rows: ReadonlyArray<PastRow>): PastDay => {
  const tasks = rows.map(([start, minutes, category, title, focused]) => ({
    title,
    category,
    start,
    minutes,
    focused,
    done: focused >= minutes * 0.7,
  }))
  return {
    name,
    short: name.slice(0, 3),
    tasks,
    planned: tasks.reduce((sum, task) => sum + task.minutes, 0),
    focused: tasks.reduce((sum, task) => sum + task.focused, 0),
    done: tasks.filter((task) => task.done).length,
  }
}

/** Last week, Monday to Sunday. */
export const LAST_WEEK: ReadonlyArray<PastDay> = [
  pastDay("Monday", [
    [at(8, 30), 30, "admin", "Plan the week", 30],
    [at(9, 15), 15, "people", "Team stand-up", 15],
    [at(9, 45), 120, "work", "Outline the audio guide", 105],
    [at(13), 60, "work", "Edit chapter one", 50],
    [at(15), 30, "admin", "Send the invoices", 25],
    [at(18), 45, "home", "Wash and fold", 20],
  ]),
  pastDay("Tuesday", [
    [at(7), 30, "health", "Morning run", 30],
    [at(9), 120, "work", "Record the test narration", 120],
    [at(11, 30), 30, "people", "Call the sound studio", 30],
    [at(13, 30), 90, "work", "Edit chapter one", 80],
    [at(16), 30, "admin", "Order the exhibit prints", 30],
    [at(19), 60, "people", "Dinner with Noor", 60],
  ]),
  pastDay("Wednesday", [
    [at(9, 15), 15, "people", "Team stand-up", 15],
    [at(10), 90, "work", "Rewrite the opening room", 45],
    [at(13), 60, "people", "Lunch with the curator", 60],
    [at(15), 60, "admin", "Sort the receipts", 15],
    [at(17), 45, "health", "Swim", 0],
  ]),
  pastDay("Thursday", [
    [at(7), 30, "health", "Morning run", 30],
    [at(8, 30), 120, "work", "Edit chapter two", 115],
    [at(11), 60, "work", "Fact-check the captions", 55],
    [at(13, 30), 90, "work", "Script the second floor", 90],
    [at(16), 30, "admin", "Renew the library cards", 30],
    [at(18), 45, "home", "Cook for the freezer", 45],
    [at(20), 30, "people", "Phone Mum", 30],
  ]),
  pastDay("Friday", [
    [at(9, 15), 15, "people", "Team stand-up", 15],
    [at(9, 45), 90, "work", "Edit chapter two", 75],
    [at(13), 45, "admin", "Write the status note", 40],
    [at(14, 30), 60, "work", "Listen to the first mix", 30],
    [at(17), 45, "health", "Climbing hall", 45],
  ]),
  pastDay("Saturday", [
    [at(10), 60, "home", "Market and groceries", 60],
    [at(14), 45, "home", "Repair the shelf", 45],
    [at(16), 60, "health", "Long walk", 45],
  ]),
  pastDay("Sunday", [
    [at(11), 45, "people", "Brunch with Ilse", 45],
    [at(16), 30, "home", "Repot the fig", 30],
    [at(19), 30, "admin", "Look over next week", 10],
  ]),
]

const total = (value: (day: PastDay) => number) =>
  LAST_WEEK.reduce((sum, day) => sum + value(day), 0)

export const WEEK_TOTALS = {
  planned: total((day) => day.planned),
  focused: total((day) => day.focused),
  done: total((day) => day.done),
  tasks: total((day) => day.tasks.length),
} as const

/** The index of the day with the most focused time. */
export const BEST_DAY = LAST_WEEK.reduce(
  (best, day, index) => (day.focused > (LAST_WEEK[best]?.focused ?? 0) ? index : best),
  0,
)

/** Focused minutes of last week by category, the largest first. */
export const WEEK_CATEGORIES = CATEGORY_IDS.map((id) => ({
  id,
  focused: LAST_WEEK.flatMap((day) => day.tasks)
    .filter((task) => task.category === id)
    .reduce((sum, task) => sum + task.focused, 0),
})).toSorted((a, b) => b.focused - a.focused)
