/** The categories a task can have, in the order every vision lists them. */
export const CATEGORIES = [
  { id: "craft", name: "Craft" },
  { id: "people", name: "People" },
  { id: "errands", name: "Errands" },
  { id: "body", name: "Body" },
  { id: "study", name: "Study" },
] as const

export type CategoryId = (typeof CATEGORIES)[number]["id"]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

/** A task of the day. Times are minutes since midnight, focused time is in seconds. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  /** When it is scheduled, or null while it waits. */
  readonly start: number | null
  readonly done: boolean
  readonly focused: number
}

export type ScheduledTask = Task & { readonly start: number }

/** A stretch of the day spent focusing on a task, in seconds since midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** The planned day runs from six in the morning to midnight, in steps of a quarter of an hour. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const DAY_MINUTES = DAY_END - DAY_START
export const STEP = 15
export const HOURS: ReadonlyArray<number> = Array.from(
  { length: DAY_MINUTES / 60 },
  (_, index) => DAY_START / 60 + index,
)
export const LENGTHS = { min: 15, max: 240 } as const

/** The day shown is an example, so its date and the time its clock starts at are fixed. */
export const TODAY = {
  weekday: "Wednesday",
  day: 14,
  month: "October",
  year: 2026,
  iso: "2026-10-14",
} as const
export const CLOCK_START = (10 * 60 + 24) * 60

const task = (
  id: string,
  title: string,
  category: CategoryId,
  minutes: number,
  start: number | null,
  focusedMinutes = 0,
  done = false,
): Task => ({ id, title, category, minutes, start, done, focused: focusedMinutes * 60 })

/** Today, as every vision starts with it: eight tasks on the timeline and five waiting. */
export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  task("swim", "Swim at the harbour baths", "body", 45, 7 * 60, 45, true),
  task("lenders", "Reply to the museum lenders", "people", 30, 8 * 60 + 15, 26, true),
  task("labels", "Write the harbour room labels", "craft", 90, 9 * 60 + 15, 52),
  task("lighting", "Lighting check with Priya", "people", 45, 11 * 60 + 15),
  task("frames", "Collect the chart frames", "errands", 30, 13 * 60 + 30),
  task("model", "Paint the lighthouse model", "craft", 75, 14 * 60 + 30),
  task("reading", "Read chapter four on varnish", "study", 45, 16 * 60 + 30),
  task("dinner", "Dinner with Jonas", "people", 90, 19 * 60),
  task("rope", "Sketch the rope display", "craft", 60, null),
  task("printer", "Call the print shop", "errands", 15, null),
  task("run", "Easy run along the quay", "body", 30, null),
  task("audio", "Review the audio guide script", "study", 75, null),
  task("parcel", "Pick up the brass hooks", "errands", 30, null),
]

const session = (taskId: string, from: number, to: number): Session => ({
  taskId,
  from: from * 60,
  to: to * 60,
})

/** When the focused time of the example tasks was spent. */
export const EXAMPLE_SESSIONS: ReadonlyArray<Session> = [
  session("swim", 7 * 60, 7 * 60 + 45),
  session("lenders", 8 * 60 + 17, 8 * 60 + 43),
  session("labels", 9 * 60 + 18, 10 * 60 + 10),
]

/** A task of a past day. Everything is in minutes. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly weekday: string
  readonly short: string
  readonly day: number
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
  /** Focused time as a share of planned time, from 0 to 1. */
  readonly share: number
}

/** Title, category, start hour, planned minutes, focused minutes, done. */
type PastRow = readonly [string, CategoryId, number, number, number, 0 | 1]

const pastDay = (weekday: string, day: number, rows: ReadonlyArray<PastRow>): PastDay => {
  const tasks = rows.map(([title, category, start, minutes, focused, done]) => ({
    title,
    category,
    start: start * 60,
    minutes,
    focused,
    done: done === 1,
  }))
  const planned = tasks.reduce((sum, { minutes }) => sum + minutes, 0)
  const focused = tasks.reduce((sum, item) => sum + item.focused, 0)
  return {
    weekday,
    short: weekday.slice(0, 3),
    day,
    tasks,
    planned,
    focused,
    done: tasks.filter((item) => item.done).length,
    share: focused / planned,
  }
}

const MONDAY = pastDay("Monday", 5, [
  ["Swim at the harbour baths", "body", 7, 45, 45, 1],
  ["Plan the exhibition week", "craft", 9, 60, 52, 1],
  ["Call with the lenders", "people", 10.5, 45, 40, 1],
  ["Cut the plinth templates", "craft", 13, 120, 84, 0],
  ["Read about brass care", "study", 16, 45, 30, 1],
])

/** Last week, Monday to Sunday. */
export const WEEK: readonly [PastDay, ...ReadonlyArray<PastDay>] = [
  MONDAY,
  pastDay("Tuesday", 6, [
    ["Draw the floor plan", "craft", 8.5, 120, 118, 1],
    ["Lunch with Priya", "people", 12, 60, 55, 1],
    ["Build the sail stand", "craft", 13.5, 105, 96, 1],
    ["Order linen thread", "errands", 16, 15, 12, 1],
    ["Run along the quay", "body", 17.5, 45, 41, 1],
    ["Read chapter two", "study", 20, 45, 45, 1],
  ]),
  pastDay("Wednesday", 7, [
    ["Dentist", "body", 8.5, 45, 45, 1],
    ["Write the wall texts", "craft", 10, 120, 48, 0],
    ["Pick up the paint", "errands", 13, 30, 28, 1],
    ["Meet the electrician", "people", 14.5, 60, 35, 0],
  ]),
  pastDay("Thursday", 8, [
    ["Write the wall texts", "craft", 8, 135, 131, 1],
    ["Review with the curator", "people", 11, 60, 58, 1],
    ["Sand the plinths", "craft", 13, 120, 104, 1],
    ["Return the ladder", "errands", 15.5, 30, 24, 1],
    ["Read chapter three", "study", 17, 60, 42, 1],
    ["Yoga", "body", 19, 45, 45, 1],
  ]),
  pastDay("Friday", 9, [
    ["Answer the press office", "people", 9, 45, 38, 1],
    ["Paint the plinths", "craft", 10, 150, 110, 1],
    ["Post the loan papers", "errands", 14, 30, 22, 1],
    ["Test the audio posts", "study", 15, 60, 26, 0],
  ]),
  pastDay("Saturday", 10, [
    ["Long swim", "body", 9, 60, 60, 1],
    ["Market and hardware shop", "errands", 11, 60, 47, 1],
    ["Repair the kitchen shelf", "craft", 14, 60, 33, 0],
  ]),
  pastDay("Sunday", 11, [
    ["Walk to the headland", "body", 10, 90, 88, 1],
    ["Letters to family", "people", 15, 45, 31, 1],
  ]),
]

export const WEEK_NAME = "5 to 11 October"

const sum = (value: (day: PastDay) => number) => WEEK.reduce((total, day) => total + value(day), 0)

export const WEEK_TOTALS = {
  planned: sum((day) => day.planned),
  focused: sum((day) => day.focused),
  done: sum((day) => day.done),
  tasks: sum((day) => day.tasks.length),
} as const

const dayWithMost = (value: (day: PastDay) => number) =>
  WEEK.reduce((best, day) => (value(day) > value(best) ? day : best))

/** The day with the most focused time, and the day that kept least of its plan. */
export const BEST_DAY = dayWithMost((day) => day.focused)
export const HARDEST_DAY = dayWithMost((day) => -day.share)

/** Where last week's focused minutes went, most first. */
export const WEEK_CATEGORIES = CATEGORIES.map(({ id, name }) => ({
  id,
  name,
  focused: WEEK.flatMap((day) => day.tasks)
    .filter((item) => item.category === id)
    .reduce((total, item) => total + item.focused, 0),
})).toSorted((a, b) => b.focused - a.focused)

/** The end of a slot, in minutes since midnight. */
export const endOf = (item: { readonly start: number; readonly minutes: number }) =>
  item.start + item.minutes

export const isScheduled = (item: Task): item is ScheduledTask => item.start !== null

export const byStart = (tasks: ReadonlyArray<Task>) =>
  tasks.filter(isScheduled).toSorted((a, b) => a.start - b.start)

/** The closest slot inside the day that holds `minutes` from around `start`. */
export const clampStart = (start: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(start / STEP) * STEP))

/** The scheduled task that a slot would overlap, leaving out the task `id` itself. */
export const clashOf = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  minutes: number,
) =>
  byStart(tasks).find(
    (other) => other.id !== id && start < endOf(other) && start + minutes > other.start,
  )

/** The first free slot of `minutes` from `from` on, or the last one before it when none is left. */
export const firstFree = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  minutes: number,
  from: number,
) => {
  const fits = (start: number) =>
    start >= DAY_START &&
    start <= DAY_END - minutes &&
    clashOf(tasks, id, start, minutes) === undefined
  const first = Math.max(DAY_START, Math.ceil(from / STEP) * STEP)
  for (let start = first; start < DAY_END; start += STEP) if (fits(start)) return start
  for (let start = first - STEP; start >= DAY_START; start -= STEP) if (fits(start)) return start
  return null
}

const two = (value: number) => String(value).padStart(2, "0")

/** A time of day such as 09:15, from minutes since midnight. */
export const clock = (minutes: number) =>
  `${two(Math.floor(minutes / 60) % 24)}:${two(Math.floor(minutes) % 60)}`

export const span = (item: { readonly start: number; readonly minutes: number }) =>
  `${clock(item.start)} to ${clock(endOf(item))}`

/** A length such as 1 h 30 min, from minutes. */
export const length = (minutes: number) => {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** What a timer shows for `seconds`: 38:00, or 1:52:00 from a hundred minutes on. */
export const timer = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds))
  const minutes = Math.floor(whole / 60)
  if (minutes < 100) return `${two(minutes)}:${two(whole % 60)}`
  return `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(whole % 60)}`
}

export const percent = (share: number) => `${Math.round(share * 100)}%`

/** The seconds a task still needs. */
export const leftOf = (item: Task) => Math.max(0, item.minutes * 60 - item.focused)

/** How much of a task is focused, from 0 to 1. */
export const shareOf = (item: Task) => Math.min(1, item.focused / (item.minutes * 60))
