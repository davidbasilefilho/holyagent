// The example content every vision shares: the categories, today's tasks and last week's record.
// Times are minutes after midnight, and focused time is in seconds.

/** The planner's day: 06:00 to midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
/** Everything on the timeline snaps to a quarter of an hour. */
export const STEP = 15
export const MAX_LENGTH = 240

export type CategoryId = "deep" | "admin" | "people" | "health" | "home"

export interface Category {
  readonly id: CategoryId
  readonly name: string
}

export const CATEGORIES: ReadonlyArray<Category> = [
  { id: "deep", name: "Deep work" },
  { id: "admin", name: "Admin" },
  { id: "people", name: "People" },
  { id: "health", name: "Health" },
  { id: "home", name: "Home" },
]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** The planned length in minutes. */
  readonly minutes: number
  /** When it starts today, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds focused so far. */
  readonly focused: number
}

/** A stretch of the day the timer ran on a task, in seconds after midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** The latest and earliest opening of the example day that leaves room for its tasks around it. */
const EARLIEST = 9 * 60
const LATEST = 19 * 60 + 30

export interface Opening {
  /** Today as an ISO date, without a time zone. */
  readonly date: string
  /** The time the page opened, in seconds after midnight. */
  readonly now: number
  /** How many seconds of the day pass in one real second. */
  readonly speed: number
}

const isoDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`

/** The opening the static export is rendered with, before the browser knows the time. */
export const STATIC_OPENING: Opening = { date: "2026-01-14", now: 10.4 * 3600, speed: 1 }

let opening: Opening | undefined

/**
 * The real date and time when the page opened. The example tasks sit around that time, so it is
 * held between 09:00 and 19:30, where all of them fit in the day. `?speed=60` makes a minute of
 * the day pass in a second, to watch a whole focus session.
 */
export const liveOpening = (): Opening => {
  if (opening !== undefined) return opening
  const date = new Date()
  const seconds = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds()
  const speed = Number(new URLSearchParams(window.location.search).get("speed") ?? 1)
  opening = {
    date: isoDate(date),
    now: Math.min(LATEST * 60, Math.max(EARLIEST * 60, seconds)),
    speed: Number.isFinite(speed) && speed >= 1 ? Math.min(speed, 600) : 1,
  }
  return opening
}

/** Today's example tasks, placed around the time the day opens at. */
export const exampleTasks = (now: number): ReadonlyArray<Task> => {
  const anchor = Math.floor(now / 60 / STEP) * STEP
  const at = (offset: number) => anchor + offset
  return [
    {
      id: "t1",
      title: "Reply to Priya’s notes",
      category: "admin",
      minutes: 30,
      start: at(-165),
      done: true,
      focused: 26 * 60,
    },
    {
      id: "t2",
      title: "Sketch the onboarding flow",
      category: "deep",
      minutes: 75,
      start: at(-120),
      done: true,
      focused: 71 * 60,
    },
    {
      id: "t3",
      title: "Write the launch post",
      category: "deep",
      minutes: 90,
      start: at(-15),
      done: false,
      focused: 12 * 60,
    },
    {
      id: "t4",
      title: "Call with Mateo",
      category: "people",
      minutes: 30,
      start: at(90),
      done: false,
      focused: 0,
    },
    {
      id: "t5",
      title: "Walk along the harbour",
      category: "health",
      minutes: 45,
      start: at(135),
      done: false,
      focused: 0,
    },
    {
      id: "t6",
      title: "Send the invoice",
      category: "admin",
      minutes: 15,
      start: at(210),
      done: false,
      focused: 0,
    },
    {
      id: "t7",
      title: "Edit the interview clips",
      category: "deep",
      minutes: 60,
      start: null,
      done: false,
      focused: 0,
    },
    {
      id: "t8",
      title: "Book the train to Porto",
      category: "admin",
      minutes: 15,
      start: null,
      done: false,
      focused: 0,
    },
    {
      id: "t9",
      title: "Plan Sunday lunch with Ana",
      category: "people",
      minutes: 30,
      start: null,
      done: false,
      focused: 0,
    },
    {
      id: "t10",
      title: "Repot the lemon tree",
      category: "home",
      minutes: 45,
      start: null,
      done: false,
      focused: 0,
    },
  ]
}

/** When the timer ran earlier today, matching the example tasks above. */
export const exampleSessions = (now: number): ReadonlyArray<Session> => {
  const anchor = Math.floor(now / 60 / STEP) * STEP
  const from = (offset: number) => (anchor + offset) * 60
  return [
    { taskId: "t1", from: from(-163), to: from(-137) },
    { taskId: "t2", from: from(-119), to: from(-48) },
    { taskId: "t3", from: from(-13), to: from(-1) },
  ]
}

export interface WeekTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  /** Planned and focused minutes. */
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

export interface WeekDay {
  /** Days after Monday. */
  readonly index: number
  readonly name: string
  readonly tasks: ReadonlyArray<WeekTask>
}

type Row = readonly [string, CategoryId, string, number, number, boolean]

const day = (index: number, name: string, rows: ReadonlyArray<Row>): WeekDay => ({
  index,
  name,
  tasks: rows.map(([title, category, time, planned, focused, done]) => ({
    title,
    category,
    start: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)),
    planned,
    focused,
    done,
  })),
})

/** Last week, Monday to Sunday: every task that was planned and what became of it. */
export const WEEK: ReadonlyArray<WeekDay> = [
  day(0, "Monday", [
    ["Plan the week", "admin", "08:30", 30, 28, true],
    ["Outline the launch post", "deep", "09:15", 90, 84, true],
    ["Stand-up with the studio", "people", "11:00", 30, 30, true],
    ["Fix the export bug", "deep", "13:00", 120, 97, true],
    ["Swim", "health", "18:00", 45, 45, true],
  ]),
  day(1, "Tuesday", [
    ["Interview Lena", "people", "09:00", 60, 60, true],
    ["Transcribe the interview", "deep", "10:15", 90, 52, false],
    ["Pay the studio rent", "admin", "13:30", 15, 12, true],
    ["Draw the icon set", "deep", "14:00", 105, 88, true],
    ["Groceries", "home", "18:30", 45, 40, true],
  ]),
  day(2, "Wednesday", [
    ["Draft the pricing page", "deep", "08:45", 120, 118, true],
    ["Lunch with Ana", "people", "12:30", 60, 60, true],
    ["Prototype the timer", "deep", "14:00", 150, 141, true],
    ["Answer support mail", "admin", "17:00", 30, 24, true],
    ["Stretch", "health", "19:00", 30, 30, true],
    ["Fix the bathroom tap", "home", "20:00", 30, 26, true],
  ]),
  day(3, "Thursday", [
    ["Dentist", "health", "09:00", 60, 60, true],
    ["Review Priya’s layouts", "people", "11:00", 45, 31, true],
    ["Finish the pricing page", "deep", "13:00", 120, 46, false],
    ["File the receipts", "admin", "16:00", 45, 0, false],
  ]),
  day(4, "Friday", [
    ["Test the prototype", "deep", "09:00", 105, 99, true],
    ["Demo for the studio", "people", "11:30", 45, 45, true],
    ["Finish the pricing page", "deep", "13:30", 90, 82, true],
    ["File the receipts", "admin", "15:30", 45, 38, true],
    ["Climb with Mateo", "health", "18:00", 90, 90, true],
  ]),
  day(5, "Saturday", [
    ["Clean the workshop", "home", "10:00", 75, 58, true],
    ["Long run", "health", "12:00", 60, 60, true],
    ["Sort the photo archive", "deep", "15:00", 60, 0, false],
  ]),
  day(6, "Sunday", [
    ["Bake bread", "home", "10:30", 45, 45, true],
    ["Call home", "people", "17:00", 30, 34, true],
  ]),
]

const total = (tasks: ReadonlyArray<WeekTask>, pick: (task: WeekTask) => number) =>
  tasks.reduce((sum, task) => sum + pick(task), 0)

export interface Totals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly count: number
}

/** The planned and focused minutes and the finished tasks of one day or of several. */
export const totalsOf = (tasks: ReadonlyArray<WeekTask>): Totals => ({
  planned: total(tasks, (task) => task.planned),
  focused: total(tasks, (task) => task.focused),
  done: tasks.filter((task) => task.done).length,
  count: tasks.length,
})

export const WEEK_TOTALS = totalsOf(WEEK.flatMap((weekday) => weekday.tasks))

/** Where last week's focus went, the largest category first. */
export const WEEK_BY_CATEGORY = CATEGORIES.map((category) => ({
  ...category,
  focused: total(
    WEEK.flatMap((weekday) => weekday.tasks).filter((task) => task.category === category.id),
    (task) => task.focused,
  ),
})).toSorted((a, b) => b.focused - a.focused)
