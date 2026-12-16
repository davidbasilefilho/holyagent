/**
 * Tide's shared data: the types, the example content every vision starts from and small pure
 * helpers for times and schedules. Everything lives in memory; nothing reaches a server.
 */

/** What kind of work a task is, used for grouping and color. */
export type Category = "deep" | "admin" | "meeting" | "personal" | "health"

export interface CategoryInfo {
  readonly id: Category
  readonly label: string
}

export const CATEGORIES: readonly CategoryInfo[] = [
  { id: "deep", label: "Deep work" },
  { id: "admin", label: "Admin" },
  { id: "meeting", label: "Meeting" },
  { id: "personal", label: "Personal" },
  { id: "health", label: "Health" },
]

export function categoryLabel(category: Category): string {
  return CATEGORIES.find((item) => item.id === category)?.label ?? category
}

export interface Task {
  readonly id: string
  readonly title: string
  /** Planned length in minutes. */
  readonly minutes: number
  readonly category: Category
  readonly done: boolean
  /** Start on today's timeline, in minutes after midnight; `null` while unscheduled. */
  readonly start: number | null
  /** Focus time already spent on the task today, in milliseconds. */
  readonly focusedMs: number
  readonly notes: string
}

/** The fields a person sets when adding or editing a task. */
export interface TaskInput {
  readonly title: string
  readonly minutes: number
  readonly category: Category
  readonly notes?: string
}

/** The visible span of today's timeline, in minutes after midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 23 * 60
/** Every start snaps to this many minutes. */
export const SLOT_MINUTES = 15
/** The lengths offered when adding or editing a task. */
export const DURATION_CHOICES: readonly number[] = [15, 30, 45, 60, 90, 120]

const MINUTE_MS = 60_000

/** Today's example tasks: four on the timeline, four waiting to be scheduled. */
export const EXAMPLE_TASKS: readonly Task[] = [
  {
    id: "t-standup",
    title: "Team stand-up",
    minutes: 15,
    category: "meeting",
    done: true,
    start: 9 * 60,
    focusedMs: 15 * MINUTE_MS,
    notes: "Share the onboarding draft status.",
  },
  {
    id: "t-onboarding",
    title: "Write the onboarding guide",
    minutes: 90,
    category: "deep",
    done: false,
    start: 9 * 60 + 30,
    focusedMs: 20 * MINUTE_MS,
    notes: "Sections three to five; screenshots last.",
  },
  {
    id: "t-lunch-run",
    title: "Run along the river",
    minutes: 45,
    category: "health",
    done: false,
    start: 12 * 60 + 30,
    focusedMs: 0,
    notes: "",
  },
  {
    id: "t-design-review",
    title: "Design review with Mara",
    minutes: 60,
    category: "meeting",
    done: false,
    start: 14 * 60,
    focusedMs: 0,
    notes: "Bring the checkout flow sketches.",
  },
  {
    id: "t-invoices",
    title: "Send November invoices",
    minutes: 30,
    category: "admin",
    done: false,
    start: null,
    focusedMs: 0,
    notes: "",
  },
  {
    id: "t-reading",
    title: "Read the caching paper",
    minutes: 60,
    category: "deep",
    done: false,
    start: null,
    focusedMs: 0,
    notes: "Take notes for Friday's discussion.",
  },
  {
    id: "t-dentist",
    title: "Book the dentist",
    minutes: 15,
    category: "personal",
    done: false,
    start: null,
    focusedMs: 0,
    notes: "",
  },
  {
    id: "t-inbox",
    title: "Clear the inbox",
    minutes: 30,
    category: "admin",
    done: false,
    start: null,
    focusedMs: 0,
    notes: "",
  },
]

/** One past day in the weekly review. */
export interface ReviewDay {
  /** Short weekday name, such as "Mon". */
  readonly weekday: string
  /** Day of the month. */
  readonly date: number
  readonly plannedMinutes: number
  readonly focusedMinutes: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  /** Number of focus sessions run that day. */
  readonly sessions: number
  /** Focused minutes by category; they add up to `focusedMinutes`. */
  readonly byCategory: Readonly<Record<Category, number>>
  /** One line on how the day went. */
  readonly note: string
}

/** The past week, Monday to Sunday, before today. Made up but plausible. */
export const PAST_WEEK: readonly ReviewDay[] = [
  {
    weekday: "Mon",
    date: 7,
    plannedMinutes: 360,
    focusedMinutes: 295,
    tasksPlanned: 8,
    tasksDone: 7,
    sessions: 9,
    byCategory: { deep: 170, admin: 45, meeting: 60, personal: 0, health: 20 },
    note: "Strong start; the API draft went out before lunch.",
  },
  {
    weekday: "Tue",
    date: 8,
    plannedMinutes: 330,
    focusedMinutes: 210,
    tasksPlanned: 7,
    tasksDone: 4,
    sessions: 6,
    byCategory: { deep: 90, admin: 30, meeting: 75, personal: 15, health: 0 },
    note: "Meetings ran long and broke up the afternoon.",
  },
  {
    weekday: "Wed",
    date: 9,
    plannedMinutes: 390,
    focusedMinutes: 340,
    tasksPlanned: 9,
    tasksDone: 8,
    sessions: 11,
    byCategory: { deep: 200, admin: 40, meeting: 45, personal: 10, health: 45 },
    note: "Best day of the week: two long deep-work blocks.",
  },
  {
    weekday: "Thu",
    date: 10,
    plannedMinutes: 300,
    focusedMinutes: 250,
    tasksPlanned: 6,
    tasksDone: 5,
    sessions: 7,
    byCategory: { deep: 120, admin: 60, meeting: 50, personal: 20, health: 0 },
    note: "Steady; the invoices slipped to Friday.",
  },
  {
    weekday: "Fri",
    date: 11,
    plannedMinutes: 270,
    focusedMinutes: 185,
    tasksPlanned: 7,
    tasksDone: 5,
    sessions: 5,
    byCategory: { deep: 60, admin: 55, meeting: 40, personal: 0, health: 30 },
    note: "Short day; wrapped up early for the trip.",
  },
  {
    weekday: "Sat",
    date: 12,
    plannedMinutes: 90,
    focusedMinutes: 75,
    tasksPlanned: 3,
    tasksDone: 3,
    sessions: 2,
    byCategory: { deep: 0, admin: 0, meeting: 0, personal: 30, health: 45 },
    note: "Errands and a long walk.",
  },
  {
    weekday: "Sun",
    date: 13,
    plannedMinutes: 60,
    focusedMinutes: 40,
    tasksPlanned: 2,
    tasksDone: 1,
    sessions: 1,
    byCategory: { deep: 25, admin: 15, meeting: 0, personal: 0, health: 0 },
    note: "Light planning for the week ahead.",
  },
]

export interface WeekTotals {
  readonly plannedMinutes: number
  readonly focusedMinutes: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  readonly sessions: number
  /** Focused share of planned time, from 0 to 1. */
  readonly focusRatio: number
  readonly bestDay: ReviewDay
  readonly byCategory: Readonly<Record<Category, number>>
}

/** Sums a week of review days. */
export function weekTotals(days: readonly ReviewDay[] = PAST_WEEK): WeekTotals {
  const byCategory: Record<Category, number> = {
    deep: 0,
    admin: 0,
    meeting: 0,
    personal: 0,
    health: 0,
  }
  let plannedMinutes = 0
  let focusedMinutes = 0
  let tasksPlanned = 0
  let tasksDone = 0
  let sessions = 0
  let bestDay = days[0] ?? PAST_WEEK[0]!
  for (const day of days) {
    plannedMinutes += day.plannedMinutes
    focusedMinutes += day.focusedMinutes
    tasksPlanned += day.tasksPlanned
    tasksDone += day.tasksDone
    sessions += day.sessions
    for (const category of CATEGORIES) byCategory[category.id] += day.byCategory[category.id]
    if (day.focusedMinutes > bestDay.focusedMinutes) bestDay = day
  }
  return {
    plannedMinutes,
    focusedMinutes,
    tasksPlanned,
    tasksDone,
    sessions,
    focusRatio: plannedMinutes === 0 ? 0 : focusedMinutes / plannedMinutes,
    bestDay,
    byCategory,
  }
}

/** "9:30 AM" style clock time for minutes after midnight. */
export function formatClock(minutes: number): string {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440
  const hours24 = Math.floor(total / 60)
  const mins = total % 60
  const suffix = hours24 < 12 ? "AM" : "PM"
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12
  return `${hours12}:${String(mins).padStart(2, "0")} ${suffix}`
}

/** "1 h 30 min", "45 min" or "2 h" for a length in minutes. */
export function formatDuration(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes))
  const hours = Math.floor(rounded / 60)
  const mins = rounded % 60
  if (hours === 0) return `${mins} min`
  if (mins === 0) return `${hours} h`
  return `${hours} h ${mins} min`
}

/** "24:59" or "1:04:59" countdown text for a length in milliseconds. */
export function formatTimer(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const mm = String(minutes).padStart(hours > 0 ? 2 : 1, "0")
  const ss = String(seconds).padStart(2, "0")
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}

/** Snaps a start to the slot grid and keeps the whole task inside the day. */
export function clampStart(start: number, minutes: number): number {
  const snapped = Math.round(start / SLOT_MINUTES) * SLOT_MINUTES
  return Math.min(Math.max(snapped, DAY_START), DAY_END - minutes)
}

/** The scheduled tasks, other than `ignoreId`, that a task at `start` for `minutes` would overlap. */
export function overlapping(
  tasks: readonly Task[],
  start: number,
  minutes: number,
  ignoreId?: string,
): Task[] {
  const end = start + minutes
  return tasks.filter(
    (task) =>
      task.id !== ignoreId &&
      task.start !== null &&
      task.start < end &&
      start < task.start + task.minutes,
  )
}

/** The earliest free start at or after `from` that fits `minutes`, or `null` when the day is full. */
export function firstFreeStart(
  tasks: readonly Task[],
  minutes: number,
  from: number = DAY_START,
  ignoreId?: string,
): number | null {
  for (let start = clampStart(from, minutes); start + minutes <= DAY_END; start += SLOT_MINUTES) {
    if (overlapping(tasks, start, minutes, ignoreId).length === 0) return start
  }
  return null
}

/** Tasks on the timeline, earliest first. */
export function scheduledTasks(tasks: readonly Task[]): Task[] {
  return tasks
    .filter((task) => task.start !== null)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))
}

/** Tasks still waiting for a place on the timeline. */
export function unscheduledTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter((task) => task.start === null)
}

/**
 * Today's live numbers, in the same shape the weekly review uses for past days. Planned minutes
 * count the timeline; the task counts cover every task on today's list, so "done of planned"
 * always compares the same set.
 */
export function todaySummary(tasks: readonly Task[]): {
  plannedMinutes: number
  focusedMinutes: number
  tasksPlanned: number
  tasksDone: number
} {
  const scheduled = tasks.filter((task) => task.start !== null)
  return {
    plannedMinutes: scheduled.reduce((sum, task) => sum + task.minutes, 0),
    focusedMinutes: Math.round(tasks.reduce((sum, task) => sum + task.focusedMs, 0) / MINUTE_MS),
    tasksPlanned: tasks.length,
    tasksDone: tasks.filter((task) => task.done).length,
  }
}
