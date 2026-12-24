// The example content every vision shares: the categories, today's tasks and the past week.
// Nothing here is stored or fetched, so a reload starts the day again.

export const CATEGORIES = [
  { id: "deep", name: "Deep work" },
  { id: "admin", name: "Admin" },
  { id: "people", name: "People" },
  { id: "health", name: "Health" },
  { id: "home", name: "Home" },
] as const

export type CategoryId = (typeof CATEGORIES)[number]["id"]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

/** The first and last minute of the day a task can be scheduled in: 06:00 to midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
/** Every start and every duration is a multiple of this many minutes. */
export const STEP = 15

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** The planned length in minutes. */
  readonly minutes: number
  /** The minute of the day it starts at, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus spent on it so far. */
  readonly focused: number
}

/** A stretch of the day that was really spent focusing, in minutes of the day. */
export interface Session {
  readonly taskId: string
  readonly start: number
  readonly end: number
}

type Row = readonly [title: string, category: CategoryId, minutes: number, start: number | null]

const TODAY: ReadonlyArray<Row> = [
  ["Swim at the harbour pool", "health", 30, 7 * 60 + 30],
  ["Draft the grant application", "deep", 90, 9 * 60],
  ["Call Ines about the lease", "people", 30, 10 * 60 + 45],
  ["Send this month's invoices", "admin", 45, 11 * 60 + 30],
  ["Edit chapter four", "deep", 75, 13 * 60 + 30],
  ["Review Omar's sketches", "people", 45, 15 * 60 + 30],
  ["Cook dinner for four", "home", 60, 18 * 60 + 30],
  ["Pack for the train", "home", 15, 21 * 60],
  ["Outline Friday's talk", "deep", 60, null],
  ["Write back to Grandma", "people", 30, null],
  ["Fix the bike's rear brake", "home", 45, null],
  ["Book the dentist", "admin", 15, null],
  ["Stretch for ten minutes", "health", 15, null],
]

/** The task that was left unfinished when its time went by, as one usually is. */
const LEFT_OPEN = "Send this month's invoices"

/**
 * Today's tasks as they stand at `now` (a minute of the day): what is over is done, the one the
 * day is in the middle of is partly focused, and the rest is still ahead.
 */
export const seedDay = (now: number) => {
  const tasks: Array<Task> = []
  const sessions: Array<Session> = []
  for (const [index, [title, category, minutes, start]] of TODAY.entries()) {
    const id = `task-${index + 1}`
    let spent = 0
    let done = false
    if (start !== null && start < now) {
      const over = start + minutes <= now
      done = over && title !== LEFT_OPEN
      const share = done ? 1 - (index % 3) * 0.08 : over ? 0.4 : 0.75
      spent = Math.floor(Math.min(minutes, now - start) * share)
      if (spent > 0) sessions.push({ taskId: id, start, end: start + spent })
    }
    tasks.push({ id, title, category, minutes, start, done, focused: spent * 60 })
  }
  return { tasks, sessions }
}

export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  /** Minutes of focus it got. */
  readonly focused: number
  readonly done: boolean
}

type PastRow = readonly [
  start: string,
  minutes: number,
  focused: number,
  done: 0 | 1,
  category: CategoryId,
  title: string,
]

// One list for each day of the week, Sunday first, so a day off always falls on the right weekday.
const PAST: ReadonlyArray<ReadonlyArray<PastRow>> = [
  [
    ["09:30", 60, 60, 1, "health", "Walk the coast path"],
    ["11:30", 45, 30, 1, "home", "Repot the lemon tree"],
    ["16:00", 60, 0, 0, "deep", "Sketch the talk"],
    ["18:00", 75, 75, 1, "home", "Sunday roast"],
  ],
  [
    ["07:30", 30, 30, 1, "health", "Swim at the harbour pool"],
    ["09:00", 120, 105, 1, "deep", "Edit chapter one"],
    ["11:30", 45, 45, 1, "people", "Planning with Omar"],
    ["13:30", 60, 45, 1, "admin", "Sort the receipts"],
    ["15:00", 60, 30, 0, "deep", "Read the grant rules"],
    ["18:30", 45, 45, 1, "home", "Cook soup"],
  ],
  [
    ["08:00", 30, 30, 1, "health", "Run along the canal"],
    ["09:00", 150, 135, 1, "deep", "Edit chapter two"],
    ["13:00", 30, 30, 1, "people", "Lunch with Ines"],
    ["14:00", 90, 75, 1, "deep", "Collect grant references"],
    ["16:30", 30, 15, 1, "admin", "Renew the library card"],
  ],
  [
    ["09:00", 90, 45, 0, "deep", "Edit chapter three"],
    ["11:00", 60, 60, 1, "people", "Visit the print shop"],
    ["13:30", 45, 15, 0, "admin", "Compare insurance offers"],
    ["15:00", 60, 45, 1, "deep", "Rewrite the opening"],
    ["19:00", 60, 60, 1, "home", "Fix the hallway shelf"],
  ],
  [
    ["07:30", 30, 30, 1, "health", "Swim at the harbour pool"],
    ["09:00", 120, 120, 1, "deep", "Edit chapter three"],
    ["11:30", 30, 30, 1, "admin", "Answer the landlord"],
    ["13:30", 90, 90, 1, "deep", "Plan the grant budget"],
    ["15:30", 45, 45, 1, "people", "Feedback for Omar"],
    ["18:00", 45, 30, 1, "home", "Bake bread"],
  ],
  [
    ["09:00", 90, 75, 1, "deep", "Outline the grant"],
    ["11:00", 45, 30, 1, "admin", "Pay the bills"],
    ["14:00", 60, 60, 1, "people", "Coffee with the choir"],
    ["16:00", 60, 0, 0, "deep", "Proofread chapter one"],
    ["20:00", 30, 30, 1, "health", "Evening yoga"],
  ],
  [
    ["10:00", 45, 45, 1, "home", "Market and groceries"],
    ["12:00", 60, 60, 1, "people", "Lunch at Grandma's"],
    ["15:00", 45, 30, 1, "health", "Swim with Noor"],
    ["17:00", 30, 0, 0, "home", "Clean the bike"],
  ],
]

const minuteOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))

/** What was planned and done on a weekday (0 is Sunday) of the past week. */
export const pastDay = (weekday: number): ReadonlyArray<PastTask> =>
  (PAST[weekday] ?? []).map(([start, minutes, focused, done, category, title]) => ({
    start: minuteOf(start),
    minutes,
    focused,
    done: done === 1,
    category,
    title,
  }))
