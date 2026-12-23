/** The example content every vision shares: the categories, today's tasks and the week behind us. */

/** The first and last minute of the day a task can sit on: 06:00 to midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
/** Tasks start and end on the quarter hour. */
export const STEP = 15

export const CATEGORIES = ["deep", "people", "admin", "body", "home"] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_NAME: Readonly<Record<Category, string>> = {
  deep: "Deep work",
  people: "People",
  admin: "Admin",
  body: "Health",
  home: "Home",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** Planned length in minutes, a multiple of {@link STEP}. */
  readonly minutes: number
  /** Minute of the day the task starts at, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
}

/** A stretch of focus on a task, in minutes of the day. The running one has no end yet. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number | null
}

const TODAY: ReadonlyArray<readonly [string, Category, number, number | null]> = [
  ["Morning swim", "body", 45, 7 * 60],
  ["Answer overnight email", "admin", 30, 8 * 60 + 15],
  ["Draft the harbour report", "deep", 75, 9 * 60],
  ["Edit the interview", "deep", 60, 10 * 60 + 30],
  ["Call Ines about the survey", "people", 30, 11 * 60 + 45],
  ["Lunch and a walk", "body", 45, 12 * 60 + 30],
  ["Review the map proofs", "deep", 45, 14 * 60],
  ["Team check-in", "people", 30, 16 * 60],
  ["Cook dinner with Sam", "home", 60, 18 * 60 + 45],
  ["Read two chapters", "home", 45, 21 * 60],
  ["Sketch the exhibit layout", "deep", 90, null],
  ["Book the dentist", "admin", 15, null],
  ["Fix the bike light", "home", 30, null],
  ["Reply to Noor", "people", 15, null],
  ["Stretch for the back", "body", 30, null],
  ["Sort the receipts", "admin", 45, null],
]

/** How many minutes of focus each finished example task fell short of its plan. */
const SHORTFALL = [0, 8, 4, 6, 0, 12, 3, 0, 5, 0]

/** Today's example tasks as they stand at `now`: what is over is done, what is on is begun. */
export const exampleDay = (now: number) => {
  const tasks: Array<Task> = []
  const sessions: Array<Session> = []
  for (const [index, [title, category, minutes, start]] of TODAY.entries()) {
    const id = `task-${index + 1}`
    const over = start !== null && start + minutes <= now
    tasks.push({ id, title, category, minutes, start, done: over })
    if (start === null) continue
    if (over)
      sessions.push({ taskId: id, from: start, to: start + minutes - (SHORTFALL[index] ?? 0) })
    else if (now - start > 2) sessions.push({ taskId: id, from: start + 1, to: now - 1 })
  }
  return { tasks, sessions }
}

export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

type PastRow = readonly [string, Category, number, number, number]

/** The example week by weekday, Sunday first: title, category, start hour, planned, focused. */
const WEEK: ReadonlyArray<ReadonlyArray<PastRow>> = [
  [
    ["Long walk on the pier", "body", 10, 90, 90],
    ["Batch cook soup", "home", 13, 60, 60],
    ["Plan the week", "admin", 18, 30, 25],
  ],
  [
    ["Outline the harbour report", "deep", 9, 90, 80],
    ["Weekly check-in", "people", 11, 30, 30],
    ["Clear the inbox", "admin", 13, 45, 30],
    ["Read survey responses", "deep", 14, 75, 70],
    ["Evening run", "body", 18, 45, 45],
  ],
  [
    ["Write the method section", "deep", 8.5, 120, 105],
    ["Coffee with Noor", "people", 11, 45, 45],
    ["File expenses", "admin", 14, 30, 0],
    ["Clean tide-gauge data", "deep", 15, 90, 75],
    ["Water the plants", "home", 19, 15, 15],
  ],
  [
    ["Prepare interview questions", "deep", 9, 60, 60],
    ["Interview the harbour master", "people", 10.5, 90, 90],
    ["Transcribe the interview", "deep", 13, 120, 60],
    ["Book train tickets", "admin", 15.5, 15, 15],
    ["Swim", "body", 18, 45, 0],
  ],
  [
    ["Draft two chart captions", "deep", 8.5, 60, 60],
    ["Redraw the depth chart", "deep", 10, 120, 120],
    ["Lunch with Ines", "people", 12.5, 60, 60],
    ["Write the results section", "deep", 14, 120, 110],
    ["Renew the library card", "admin", 16.5, 15, 15],
    ["Climbing", "body", 18, 90, 90],
  ],
  [
    ["Answer review comments", "deep", 9, 90, 45],
    ["Design review", "people", 11, 60, 60],
    ["Order printer paper", "admin", 13, 15, 0],
    ["Fix the kitchen shelf", "home", 17, 45, 45],
  ],
  [
    ["Market and groceries", "home", 9.5, 75, 75],
    ["Bike to the lighthouse", "body", 11.5, 120, 105],
    ["Sort photos", "home", 16, 60, 0],
  ],
]

export interface PastDay {
  readonly key: string
  /** Short and long weekday, and the date written out. */
  readonly short: string
  readonly long: string
  readonly date: string
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const sum = <Item>(items: ReadonlyArray<Item>, value: (item: Item) => number) =>
  items.reduce((total, item) => total + value(item), 0)

/** The seven days before `today`, oldest first, with their totals. */
export const exampleWeek = (today: Date): ReadonlyArray<PastDay> =>
  [7, 6, 5, 4, 3, 2, 1].map((ago) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago)
    const tasks = (WEEK[date.getDay()] ?? []).map(([title, category, hour, planned, focused]) => ({
      title,
      category,
      start: hour * 60,
      planned,
      focused,
      // A task counts as finished once at least half of its plan was focused.
      done: focused > planned / 2,
    }))
    return {
      key: `${date.getMonth() + 1}-${date.getDate()}`,
      short: date.toLocaleDateString("en-GB", { weekday: "short" }),
      long: date.toLocaleDateString("en-GB", { weekday: "long" }),
      date: date.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      tasks,
      planned: sum(tasks, (task) => task.planned),
      focused: sum(tasks, (task) => task.focused),
      done: tasks.filter((task) => task.done).length,
    }
  })

/** What a week adds up to, and where its focus went, the largest category first. */
export const weekTotals = (week: ReadonlyArray<PastDay>) => {
  const tasks = week.flatMap((day) => day.tasks)
  const byCategory = CATEGORIES.map((category) => ({
    category,
    focused: sum(
      tasks.filter((task) => task.category === category),
      (task) => task.focused,
    ),
  })).toSorted((a, b) => b.focused - a.focused)
  const best = week.reduce<PastDay | undefined>(
    (top, day) => (top === undefined || day.focused > top.focused ? day : top),
    undefined,
  )
  return {
    planned: sum(week, (day) => day.planned),
    focused: sum(week, (day) => day.focused),
    done: sum(week, (day) => day.done),
    tasks: tasks.length,
    byCategory,
    best,
  }
}
