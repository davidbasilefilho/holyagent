/**
 * The model and the example content every vision shares: one example day (Friday 9 October 2026,
 * picked up at 10:42) and the six days before it. Nothing here knows how a vision looks.
 */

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
  /** Planned length in minutes, a multiple of {@link SLOT}. */
  readonly minutes: number
  /** Minutes after midnight, or null while the task waits unscheduled. */
  readonly start: number | null
  /** Seconds of focus spent on the task. */
  readonly focused: number
  readonly done: boolean
}

export interface Day {
  readonly id: string
  readonly weekday: string
  readonly date: number
  readonly isToday: boolean
  readonly tasks: ReadonlyArray<Task>
}

/** The planner's day runs from 06:00 to midnight in quarter-hour slots. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const DAY_MINUTES = DAY_END - DAY_START
export const SLOT = 15
export const LENGTHS = [15, 30, 45, 60, 75, 90, 105, 120, 150, 180] as const
export const HOURS = Array.from(
  { length: DAY_MINUTES / 60 + 1 },
  (_, hour) => DAY_START / 60 + hour,
)

export const TODAY = { weekday: "Friday", date: 9, month: "October", year: 2026 } as const
export const WEEK_LABEL = "3 to 9 October"
/** The example day is picked up at 10:42, in seconds after midnight. */
export const OPENING_CLOCK = (10 * 60 + 42) * 60

let serial = 0
const task = (
  title: string,
  category: CategoryId,
  minutes: number,
  start: number | null = null,
  focusedMinutes = 0,
  done = false,
): Task => {
  serial += 1
  return { id: `t${serial}`, title, category, minutes, start, focused: focusedMinutes * 60, done }
}

const at = (hour: number, minute = 0) => hour * 60 + minute

export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  task("Morning run", "health", 45, at(7), 45, true),
  task("Clear the inbox", "admin", 30, at(8, 30), 25, true),
  task("Draft the harbour report", "deep", 75, at(9), 70, true),
  task("Revise the tide tables", "deep", 60, at(10, 30), 12),
  task("Lunch with Priya", "people", 60, at(12, 30)),
  task("Call the ferry office", "admin", 30, at(14)),
  task("Sketch the exhibition panels", "deep", 90, at(15)),
  task("Cook dinner", "home", 45, at(18, 30)),
  task("Read chapter four", "deep", 60),
  task("Plan Mum’s birthday", "people", 30),
  task("Book the dentist", "health", 15),
  task("Fix the kitchen shelf", "home", 45),
  task("Reply to the school", "admin", 15),
]

/** The id the example day opens on: the task whose slot the clock is in. */
export const OPENING_TASK = EXAMPLE_TASKS[3]?.id ?? null

const PAST_DAYS: ReadonlyArray<Day> = [
  {
    id: "sat",
    weekday: "Saturday",
    date: 3,
    isToday: false,
    tasks: [
      task("Swim at the lido", "health", 60, at(9), 55, true),
      task("Market shop", "home", 45, at(10, 30), 40, true),
      task("Mend the bike", "home", 60, at(14), 20),
    ],
  },
  {
    id: "sun",
    weekday: "Sunday",
    date: 4,
    isToday: false,
    tasks: [
      task("Long walk", "health", 90, at(10), 90, true),
      task("Call Grandad", "people", 30, at(16), 30, true),
    ],
  },
  {
    id: "mon",
    weekday: "Monday",
    date: 5,
    isToday: false,
    tasks: [
      task("Plan the week", "admin", 30, at(8, 30), 30, true),
      task("Outline the harbour report", "deep", 120, at(9, 15), 105, true),
      task("Team catch-up", "people", 45, at(11, 30), 45, true),
      task("Survey notes", "deep", 90, at(14), 60, true),
      task("Expenses", "admin", 45, at(16), 10),
    ],
  },
  {
    id: "tue",
    weekday: "Tuesday",
    date: 6,
    isToday: false,
    tasks: [
      task("Morning run", "health", 45, at(7), 40, true),
      task("Chart the sandbanks", "deep", 120, at(9), 120, true),
      task("Review with Tomás", "people", 60, at(11, 30), 55, true),
      task("Write the captions", "deep", 90, at(14), 85, true),
      task("Invoices", "admin", 30, at(16), 30, true),
      task("Laundry", "home", 30, at(19), 25, true),
    ],
  },
  {
    id: "wed",
    weekday: "Wednesday",
    date: 7,
    isToday: false,
    tasks: [
      task("Site visit", "people", 120, at(9), 60, true),
      task("Harbour interviews", "deep", 90, at(13), 35),
      task("Clear the inbox", "admin", 45, at(15), 20, true),
      task("Stretch class", "health", 60, at(18), 0),
    ],
  },
  {
    id: "thu",
    weekday: "Thursday",
    date: 8,
    isToday: false,
    tasks: [
      task("Morning run", "health", 45, at(7), 45, true),
      task("Tide model", "deep", 120, at(9), 110, true),
      task("Lunch with the museum", "people", 60, at(12, 30), 60, true),
      task("Order the panels", "admin", 30, at(14), 25, true),
      task("Proofread the guide", "deep", 90, at(15), 40),
    ],
  },
]

/** The seven days of the review: six past ones and today as it stands. */
export const weekOf = (tasks: ReadonlyArray<Task>): ReadonlyArray<Day> => [
  ...PAST_DAYS,
  {
    id: "fri",
    weekday: TODAY.weekday,
    date: TODAY.date,
    isToday: true,
    tasks: byStart(tasks.filter(isScheduled)),
  },
]

export interface Summary {
  /** Minutes. */
  readonly planned: number
  /** Minutes. */
  readonly focused: number
  readonly done: number
  readonly total: number
  /** Focused over planned, 0 to 1. */
  readonly share: number
}

export const summarize = (tasks: ReadonlyArray<Task>): Summary => {
  const planned = tasks.reduce((sum, item) => sum + item.minutes, 0)
  const focused = tasks.reduce((sum, item) => sum + item.focused, 0) / 60
  return {
    planned,
    focused,
    done: tasks.filter((item) => item.done).length,
    total: tasks.length,
    share: planned === 0 ? 0 : Math.min(1, focused / planned),
  }
}

/** Minutes of focus for each category, most first. */
export const focusByCategory = (tasks: ReadonlyArray<Task>) =>
  CATEGORIES.map((category) => ({
    ...category,
    minutes:
      tasks.reduce((sum, item) => (item.category === category.id ? sum + item.focused : sum), 0) /
      60,
  })).toSorted((a, b) => b.minutes - a.minutes)

export type ScheduledTask = Task & { readonly start: number }

export const isScheduled = (item: Task): item is ScheduledTask => item.start !== null

export const byStart = <T extends Task>(tasks: ReadonlyArray<T>) =>
  tasks.toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))

export const progressOf = (item: Task) => Math.min(1, item.focused / (item.minutes * 60))

export const secondsLeft = (item: Task) => Math.max(0, item.minutes * 60 - item.focused)

const pad = (value: number) => String(value).padStart(2, "0")

/** `9:05` as `09:05`; midnight at the end of the day reads `24:00`. */
export const clockTime = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(Math.floor(minutes % 60))}`

export const spanText = (start: number, minutes: number) =>
  `${clockTime(start)}–${clockTime(start + minutes)}`

/** `75` as `1 h 15 min`. */
export const lengthText = (minutes: number) => {
  const whole = Math.floor(minutes + 1e-6)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Seconds as `47:59`; minutes keep counting past an hour (`90:00`). */
export const countdown = (seconds: number) => {
  const whole = Math.ceil(seconds - 1e-6)
  return `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}

/** The scheduled task that a run of `minutes` from `start` would run into, if any. */
export const blockerAt = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  exceptId?: string,
) =>
  tasks.find(
    (item) =>
      item.id !== exceptId &&
      item.start !== null &&
      start < item.start + item.minutes &&
      item.start < start + minutes,
  ) ?? null

export const snapStart = (raw: number, minutes: number) =>
  Math.min(DAY_END - minutes, Math.max(DAY_START, Math.round(raw / SLOT) * SLOT))

/** The free start nearest to `wanted`, or null when the day has no gap that long. */
export const nearestFree = (
  tasks: ReadonlyArray<Task>,
  wanted: number,
  minutes: number,
  exceptId?: string,
) => {
  const from = snapStart(wanted, minutes)
  for (let away = 0; away <= DAY_MINUTES; away += SLOT) {
    for (const start of [from + away, from - away]) {
      if (start < DAY_START || start + minutes > DAY_END) continue
      if (blockerAt(tasks, start, minutes, exceptId) === null) return start
    }
  }
  return null
}

/** The first free start at or after `from`, or null. */
export const nextFree = (
  tasks: ReadonlyArray<Task>,
  from: number,
  minutes: number,
  exceptId?: string,
  step = SLOT,
) => {
  for (let start = from; start >= DAY_START && start + minutes <= DAY_END; start += step)
    if (blockerAt(tasks, start, minutes, exceptId) === null) return start
  return null
}

export const cx = (...names: ReadonlyArray<string | false | null | undefined>) =>
  names.filter(Boolean).join(" ")
