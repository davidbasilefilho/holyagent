// The example content of Tide, shared by all five visions: today's tasks and last week.

export type CategoryId = "deep" | "people" | "admin" | "body" | "home"

export interface Category {
  readonly id: CategoryId
  readonly name: string
}

export const CATEGORIES: ReadonlyArray<Category> = [
  { id: "deep", name: "Deep work" },
  { id: "people", name: "People" },
  { id: "admin", name: "Admin" },
  { id: "body", name: "Movement" },
  { id: "home", name: "Home" },
]

const CATEGORY_NAMES: Readonly<Record<CategoryId, string>> = {
  deep: "Deep work",
  people: "People",
  admin: "Admin",
  body: "Movement",
  home: "Home",
}

export const categoryName = (id: CategoryId) => CATEGORY_NAMES[id]

/** The planner's day, in minutes from midnight: 06:00 to 24:00, in quarter-hour steps. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const STEP = 15

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, a multiple of {@link STEP}. */
  readonly duration: number
  /** Minutes from midnight, or null while the task waits unscheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus already logged. */
  readonly focused: number
}

/** A stretch of the day that was spent focusing on a task, in minutes from midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

type Seed = readonly [title: string, category: CategoryId, duration: number, start: number | null]

const at = (hour: number, minute = 0) => hour * 60 + minute

const TODAY: ReadonlyArray<Seed> = [
  ["Walk by the harbour", "body", 30, at(7, 30)],
  ["Draft the exhibition text", "deep", 90, at(8, 30)],
  ["Layout review with Noor", "people", 45, at(10, 15)],
  ["Edit chapter three", "deep", 75, at(11, 30)],
  ["Write the map captions", "deep", 60, at(14)],
  ["Call the printer about proofs", "people", 30, at(15, 30)],
  ["Swim", "body", 60, at(17, 30)],
  ["Cook dinner", "home", 45, at(19, 15)],
  ["Read in the armchair", "home", 45, at(21)],
  ["Reply to Tomas about the loan", "admin", 30, null],
  ["Sketch the entrance wall", "deep", 60, null],
  ["Water the plants", "home", 15, null],
  ["Book the train to Bergen", "admin", 15, null],
  ["Plan Ida's birthday", "people", 45, null],
]

/** The share of its length each finished task was focused for; the example day repeats them. */
const FOCUS_SHARES = [1, 0.92, 0.84, 0.96, 0.88] as const

/** The example day as it stands at `now`: what has ended is done, what is under way has begun. */
export const seedDay = (now: number) => {
  const sessions: Array<Session> = []
  const tasks = TODAY.map(([title, category, duration, start], index): Task => {
    const id = `task-${index + 1}`
    const base = { id, title, category, duration, start }
    if (start === null || start >= now) return { ...base, done: false, focused: 0 }
    const ended = start + duration <= now
    const share = FOCUS_SHARES[index % FOCUS_SHARES.length] ?? 1
    const length = ended ? Math.round(duration * share) : Math.floor((now - start) * 0.8)
    const from = start + (ended ? Math.floor((duration - length) / 2) : 0)
    if (length > 0) sessions.push({ taskId: id, from, to: from + length })
    return { ...base, done: ended, focused: length * 60 }
  })
  return { tasks, sessions }
}

export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly duration: number
  /** Minutes of focus logged. */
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

type PastSeed = readonly [
  title: string,
  category: CategoryId,
  start: number,
  duration: number,
  focused: number,
]

/** A past task with no focus logged was planned and never done. */
const pastDay = (name: string, seeds: ReadonlyArray<PastSeed>): PastDay => {
  const tasks = seeds.map(([title, category, start, duration, focused]) => ({
    title,
    category,
    start,
    duration,
    focused,
    done: focused > duration / 2,
  }))
  return {
    name,
    short: name.slice(0, 3),
    tasks,
    planned: tasks.reduce((sum, task) => sum + task.duration, 0),
    focused: tasks.reduce((sum, task) => sum + task.focused, 0),
    done: tasks.filter((task) => task.done).length,
  }
}

/** Last week, Monday to Sunday. */
export const WEEK: ReadonlyArray<PastDay> = [
  pastDay("Monday", [
    ["Outline the exhibition text", "deep", at(8, 30), 90, 80],
    ["Weekly plan with Noor", "people", at(10, 30), 30, 30],
    ["Edit chapter one", "deep", at(13), 90, 65],
    ["Tax folder", "admin", at(15, 30), 45, 0],
    ["Swim", "body", at(17, 30), 60, 55],
  ]),
  pastDay("Tuesday", [
    ["Edit chapter one", "deep", at(8, 30), 120, 115],
    ["Send the framing invoice", "admin", at(11), 30, 25],
    ["Archive visit", "deep", at(13), 120, 110],
    ["Coffee with Tomas", "people", at(15, 45), 45, 45],
    ["Run along the river", "body", at(17, 30), 45, 40],
    ["Cook dinner", "home", at(19), 45, 45],
  ]),
  pastDay("Wednesday", [
    ["Edit chapter two", "deep", at(9), 90, 50],
    ["Call the lender", "people", at(11), 30, 20],
    ["Label drafts", "deep", at(13, 30), 60, 25],
    ["Dentist", "body", at(15, 30), 60, 60],
    ["Laundry", "home", at(19), 30, 0],
  ]),
  pastDay("Thursday", [
    ["Edit chapter two", "deep", at(8), 120, 118],
    ["Lighting plan", "deep", at(10, 30), 90, 82],
    ["Lunch with Mira", "people", at(12, 30), 60, 60],
    ["Pick the paper stock", "admin", at(14), 45, 40],
    ["Write wall texts", "deep", at(15), 90, 88],
    ["Swim", "body", at(17, 30), 60, 55],
  ]),
  pastDay("Friday", [
    ["Write wall texts", "deep", at(8, 30), 90, 84],
    ["Layout review with Noor", "people", at(10, 30), 45, 45],
    ["Expenses", "admin", at(13), 45, 35],
    ["Photograph the models", "deep", at(14, 30), 90, 40],
    ["Dinner at Ida's", "people", at(19), 90, 90],
  ]),
  pastDay("Saturday", [
    ["Market and groceries", "home", at(10), 60, 55],
    ["Repot the ferns", "home", at(11, 30), 45, 45],
    ["Long walk", "body", at(14), 120, 105],
  ]),
  pastDay("Sunday", [
    ["Stretch", "body", at(9), 30, 30],
    ["Read the catalogue proofs", "deep", at(10, 30), 60, 35],
    ["Fix the bike", "home", at(14), 60, 0],
  ]),
]

export interface WeekTotals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
  readonly best: PastDay
  readonly categories: ReadonlyArray<{ readonly category: Category; readonly focused: number }>
}

const sumOf = (pick: (day: PastDay) => number) => WEEK.reduce((sum, day) => sum + pick(day), 0)

export const WEEK_TOTALS: WeekTotals = {
  planned: sumOf((day) => day.planned),
  focused: sumOf((day) => day.focused),
  done: sumOf((day) => day.done),
  count: sumOf((day) => day.tasks.length),
  best: WEEK.reduce((best, day) => (day.focused > best.focused ? day : best)),
  categories: CATEGORIES.map((category) => ({
    category,
    focused: WEEK.flatMap((day) => day.tasks)
      .filter((task) => task.category === category.id)
      .reduce((sum, task) => sum + task.focused, 0),
  })).toSorted((a, b) => b.focused - a.focused),
}
