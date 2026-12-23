/**
 * The example content all five visions share. It is one made-up day, Thursday 14 May, opened at
 * 10:29, and the made-up week before it. The day is fixed rather than read from the clock, so the
 * static page and the running one show the same thing at any hour.
 */

export type CategoryId = "deep" | "people" | "admin" | "body" | "home"

export interface Category {
  readonly id: CategoryId
  readonly name: string
}

/** What kind of time a task is. */
export const CATEGORIES: ReadonlyArray<Category> = [
  { id: "deep", name: "Deep work" },
  { id: "people", name: "Meetings" },
  { id: "admin", name: "Admin" },
  { id: "body", name: "Exercise" },
  { id: "home", name: "Home" },
]

const NAMES = new Map(CATEGORIES.map(({ id, name }) => [id, name]))

/** The name of a category in words. */
export const categoryName = (id: CategoryId) => NAMES.get(id) ?? id

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** How long the task is planned to take. */
  readonly minutes: number
  /** When it starts, or null while it waits unscheduled. */
  readonly start: number | null
  readonly done: boolean
  /** How much of it has been focused so far. */
  readonly focused: number
}

/** A stretch of the day that was spent focusing on a task. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

export const TODAY = {
  weekday: "Thursday",
  day: 14,
  month: "May",
  year: 2026,
  /** 10:29:42, the time the example day is opened at. */
  now: 10 * 60 + 29.7,
} as const

const at = (hour: number, minute = 0) => hour * 60 + minute

export const TASKS: ReadonlyArray<Task> = [
  task("run", "Morning run", "body", 45, at(7), 45),
  task("inbox", "Clear the inbox", "admin", 30, at(8, 30), 30),
  task("standup", "Studio stand-up", "people", 30, at(9, 15), 30),
  { ...task("proposal", "Draft the harbour proposal", "deep", 75, at(10), 29.7), done: false },
  task("lunch", "Lunch with Inês", "people", 60, at(12, 30)),
  task("drawings", "Review Tomás’s drawings", "deep", 45, at(14)),
  task("permit", "Call the permit office", "admin", 30, at(15, 15)),
  task("groceries", "Pick up groceries", "home", 45, at(17)),
  task("swim", "Swim at the lido", "body", 60, at(18, 30)),
  task("notes", "Write up the site visit", "deep", 45),
  task("workshop", "Plan the model workshop", "people", 60),
  task("invoices", "Pay the studio invoices", "admin", 30),
  task("lemon", "Repot the lemon tree", "home", 30),
  task("train", "Book the train to Aveiro", "admin", 15),
]

function task(
  id: string,
  title: string,
  category: CategoryId,
  minutes: number,
  start: number | null = null,
  focused = 0,
): Task {
  return { id, title, category, minutes, start, done: focused > 0, focused }
}

/** What was focused before the example day is opened. */
export const SESSIONS: ReadonlyArray<Session> = [
  { taskId: "run", from: at(7), to: at(7, 45) },
  { taskId: "inbox", from: at(8, 30), to: at(9) },
  { taskId: "standup", from: at(9, 15), to: at(9, 45) },
  { taskId: "proposal", from: at(10), to: TODAY.now },
]

export interface WeekTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

export interface WeekDay {
  readonly id: string
  readonly name: string
  readonly short: string
  readonly day: number
  readonly tasks: ReadonlyArray<WeekTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const past = (
  title: string,
  category: CategoryId,
  start: number,
  minutes: number,
  focused = minutes,
  done = true,
): WeekTask => ({ title, category, start, minutes, focused, done })

const weekDay = (name: string, day: number, tasks: ReadonlyArray<WeekTask>): WeekDay => ({
  id: name.toLowerCase(),
  name,
  short: name.slice(0, 3),
  day,
  tasks,
  planned: tasks.reduce((sum, { minutes }) => sum + minutes, 0),
  focused: tasks.reduce((sum, { focused }) => sum + focused, 0),
  done: tasks.filter(({ done }) => done).length,
})

/** The past week, Monday 4 to Sunday 10 May. */
export const WEEK: ReadonlyArray<WeekDay> = [
  weekDay("Monday", 4, [
    past("Plan the week", "admin", at(8, 30), 30),
    past("Studio stand-up", "people", at(9, 15), 30),
    past("Sketch the quay section", "deep", at(10), 120, 95),
    past("Call the structural engineer", "people", at(14), 45),
    past("Sort the material samples", "admin", at(16), 45, 0, false),
    past("Evening run", "body", at(18, 30), 45),
  ]),
  weekDay("Tuesday", 5, [
    past("Clear the inbox", "admin", at(8, 30), 30),
    past("Studio stand-up", "people", at(9, 15), 30),
    past("Model the boathouse roof", "deep", at(10), 150),
    past("Portfolio review", "people", at(14), 60),
    past("Detail the stair", "deep", at(15, 30), 90, 75),
    past("Fix the bike light", "home", at(18), 15),
  ]),
  weekDay("Wednesday", 6, [
    past("Studio stand-up", "people", at(9, 15), 30),
    past("Site visit at the harbour", "people", at(10, 30), 150),
    past("Write the site notes", "deep", at(14, 30), 60, 20, false),
    past("Expenses for April", "admin", at(16), 45, 0, false),
    past("Swim at the lido", "body", at(18, 30), 60, 45),
  ]),
  weekDay("Thursday", 7, [
    past("Clear the inbox", "admin", at(8, 30), 30),
    past("Studio stand-up", "people", at(9, 15), 30),
    past("Draw the tide pool plan", "deep", at(10), 120),
    past("Lunch talk on timber", "people", at(12, 30), 60),
    past("Finish the stair detail", "deep", at(14), 90),
    past("Order the model board", "admin", at(16), 30),
    past("Cook for the neighbours", "home", at(18, 30), 75),
  ]),
  weekDay("Friday", 8, [
    past("Studio stand-up", "people", at(9, 15), 30),
    past("Render the boathouse", "deep", at(10), 120, 80, false),
    past("Client call with the port", "people", at(14), 60),
    past("File the drawings", "admin", at(15, 30), 30),
    past("Evening run", "body", at(18), 45, 0, false),
  ]),
  weekDay("Saturday", 9, [
    past("Long run by the river", "body", at(8, 30), 75),
    past("Farmers’ market", "home", at(11), 45),
    past("Read about dry docks", "deep", at(16), 60, 40),
  ]),
  weekDay("Sunday", 10, [
    past("Water the balcony", "home", at(10), 30),
    past("Clean the kitchen", "home", at(11), 45, 30),
    past("Stretch", "body", at(18), 30),
  ]),
]

/** The dates the review covers. */
export const WEEK_RANGE = "4 to 10 May"

const sum = (pick: (day: WeekDay) => number) => WEEK.reduce((total, day) => total + pick(day), 0)

export const WEEK_TOTALS = {
  planned: sum(({ planned }) => planned),
  focused: sum(({ focused }) => focused),
  done: sum(({ done }) => done),
  tasks: sum(({ tasks }) => tasks.length),
  /** The most any one day had planned, the length a full bar stands for. */
  longest: Math.max(...WEEK.map(({ planned }) => planned)),
} as const

/** The day with the most focused time. */
export const BEST_DAY = WEEK.reduce((best, day) => (day.focused > best.focused ? day : best))

/** Where the focused time of the week went, most first. */
export const WEEK_CATEGORIES = CATEGORIES.map((category) => ({
  ...category,
  focused: WEEK.flatMap(({ tasks }) => tasks)
    .filter((entry) => entry.category === category.id)
    .reduce((total, { focused }) => total + focused, 0),
})).toSorted((left, right) => right.focused - left.focused)
