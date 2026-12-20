/**
 * The example content of Tide, shared by every vision: today's tasks, the tasks still waiting to be
 * scheduled, and a plausible past week for the weekly review. Everything lives in memory.
 *
 * Times are minutes since local midnight. Starts snap to quarter-hours and durations are whole
 * quarter-hours, so every vision (tiles, arcs, rows, lines) can draw them without rounding.
 */

/** A task of today. `start` is null while the task waits to be scheduled. */
export interface Task {
  readonly id: string
  readonly title: string
  /** Planned length in minutes, a whole number of quarter-hours. */
  readonly duration: number
  /** Minutes since midnight, on a quarter-hour, or null when unscheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Focused time already banked on this task, in milliseconds (excludes a running session). */
  readonly focusedMs: number
}

/** How a past task went, as the review reports it. */
export type ReviewStatus = "on time" | "delayed" | "cancelled"

/** One task of a past day. */
export interface ReviewTask {
  readonly id: string
  readonly title: string
  /** Planned start, minutes since midnight. */
  readonly start: number
  /** Planned length in minutes. */
  readonly duration: number
  /** Minutes actually focused. */
  readonly focused: number
  /** When focus actually began, minutes since midnight; null if it never did. */
  readonly actualStart: number | null
  readonly done: boolean
  readonly status: ReviewStatus
}

/** One past day of the weekly review. */
export interface ReviewDay {
  /** Local midnight of the day. */
  readonly date: Date
  /** A stable key such as `2026-12-14`. */
  readonly key: string
  /** Full weekday name, such as `Monday`. */
  readonly weekday: string
  /** Short weekday name, such as `Mon`. */
  readonly short: string
  /** A sentence or two in the planner's own words about how the day went. */
  readonly note: string
  readonly tasks: readonly ReviewTask[]
  /** Minutes planned across the day's tasks. */
  readonly planned: number
  /** Minutes focused across the day's tasks. */
  readonly focused: number
  readonly done: number
  readonly total: number
}

/** Sums over the whole review week. */
export interface ReviewTotals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly total: number
  readonly onTime: number
  readonly delayed: number
  readonly cancelled: number
  /** The day with the most focused time. */
  readonly bestDay: ReviewDay
}

export const QUARTER = 15
export const DAY_MINUTES = 24 * 60

/** The shortest and longest a task may be, in minutes. */
export const MIN_DURATION = 15
export const MAX_DURATION = 4 * 60

// ---------------------------------------------------------------------------------------------
// Today

interface SeedTask {
  readonly title: string
  readonly duration: number
  /** Offset from the anchor (the present, rounded to a quarter-hour), or null if unscheduled. */
  readonly offset: number | null
  readonly done: boolean
  readonly focused: number
}

const TODAY: readonly SeedTask[] = [
  { title: "Morning pages", duration: 30, offset: -165, done: true, focused: 30 },
  { title: "Review the quarterly budget", duration: 60, offset: -120, done: true, focused: 50 },
  { title: "Write the onboarding brief", duration: 90, offset: -30, done: false, focused: 25 },
  { title: "Coffee with Priya", duration: 45, offset: 75, done: false, focused: 0 },
  { title: "Design critique", duration: 45, offset: 165, done: false, focused: 0 },
  { title: "Run by the river", duration: 45, offset: 255, done: false, focused: 0 },
  { title: "Call the bank about the card", duration: 15, offset: null, done: false, focused: 0 },
  { title: "Draft the team newsletter", duration: 45, offset: null, done: false, focused: 0 },
  { title: "Plan Sunday dinner", duration: 30, offset: null, done: false, focused: 0 },
  { title: "Read chapter four", duration: 30, offset: null, done: false, focused: 0 },
  { title: "File the travel expenses", duration: 30, offset: null, done: false, focused: 0 },
]

/** The earliest and latest anchor, so the example day always fits between midnight and midnight. */
const ANCHOR_MIN = 165
const ANCHOR_MAX = DAY_MINUTES - 300

/**
 * Today's example tasks, laid around the present so the timeline always has something behind and
 * ahead of now: two finished tasks this morning, one under way, three still to come.
 */
export function seedTasks(nowMinutes: number): Task[] {
  const rounded = Math.round(nowMinutes / QUARTER) * QUARTER
  const anchor = Math.min(ANCHOR_MAX, Math.max(ANCHOR_MIN, rounded))
  return TODAY.map((seed, index) => ({
    id: `t${index + 1}`,
    title: seed.title,
    duration: seed.duration,
    start: seed.offset === null ? null : anchor + seed.offset,
    done: seed.done,
    focusedMs: seed.focused * 60_000,
  }))
}

// ---------------------------------------------------------------------------------------------
// The past week

/** title, planned start "HH:MM", planned minutes, focused minutes, delay in minutes (null: never started), done */
type DayRow = readonly [string, string, number, number, number | null, boolean]

interface DayTemplate {
  readonly note: string
  readonly rows: readonly DayRow[]
}

/** One template per weekday, indexed like `Date.getDay()` (0 is Sunday). */
const WEEKDAYS: readonly DayTemplate[] = [
  {
    note: "A slow Sunday. The long run went well and the meal prep ran over, so planning next week waited.",
    rows: [
      ["Long run", "08:00", 75, 75, 0, true],
      ["Water the plants", "09:45", 15, 15, 0, true],
      ["Weekly review", "10:00", 30, 30, 0, true],
      ["Meal prep", "16:00", 90, 60, 20, true],
      ["Plan next week", "19:00", 30, 0, null, false],
    ],
  },
  {
    note: "A full, steady start to the week. The roadmap draft finally took shape; the invoice export slipped to later.",
    rows: [
      ["Inbox and planning", "08:30", 30, 30, 0, true],
      ["Write the roadmap draft", "09:00", 120, 105, 5, true],
      ["Team standup", "11:15", 15, 15, 0, true],
      ["Lunch walk", "12:30", 45, 45, 0, true],
      ["Interview prep", "14:00", 60, 40, 20, true],
      ["Fix the invoice export", "15:30", 60, 0, null, false],
    ],
  },
  {
    note: "Mostly on plan. The billing spec went deep and the dentist was quick, though partner emails waited until late.",
    rows: [
      ["Morning pages", "07:30", 30, 30, 0, true],
      ["Roadmap review with Sam", "10:00", 60, 60, 0, true],
      ["Billing spec", "11:00", 90, 75, 10, true],
      ["Dentist", "14:00", 45, 45, 0, true],
      ["Reply to partner emails", "16:00", 30, 20, 15, true],
    ],
  },
  {
    note: "The hardest day. Meetings ate the morning, the quarterly numbers stayed half done and the gym never happened.",
    rows: [
      ["Inbox", "08:30", 30, 15, 25, true],
      ["Quarterly numbers", "09:00", 120, 50, 40, false],
      ["Hiring sync", "11:30", 30, 30, 0, true],
      ["Billing spec follow-up", "13:30", 90, 0, null, false],
      ["Design critique", "15:30", 45, 45, 0, true],
      ["Gym", "18:00", 60, 0, null, false],
    ],
  },
  {
    note: "The best day of the week. Everything started on time, the billing spec was finished and there was a run by the river.",
    rows: [
      ["Morning pages", "07:30", 30, 30, 0, true],
      ["Billing spec, second pass", "08:30", 120, 120, 0, true],
      ["One-to-one with Ana", "11:00", 30, 30, 0, true],
      ["Lunch with Jonas", "12:30", 60, 60, 0, true],
      ["Write the release notes", "14:00", 60, 60, 5, true],
      ["Run by the river", "18:00", 45, 45, 0, true],
    ],
  },
  {
    note: "Customer calls ran long but went well, and the quarterly numbers were closed out. Chapter three stayed unread.",
    rows: [
      ["Inbox", "09:00", 30, 30, 0, true],
      ["Customer calls", "10:00", 90, 80, 10, true],
      ["Quarterly numbers", "13:00", 90, 70, 15, true],
      ["Ship the release", "15:30", 30, 30, 0, true],
      ["Read chapter three", "21:00", 30, 0, null, false],
    ],
  },
  {
    note: "A light Saturday: the market, a stubborn bike chain and a long call with Mum.",
    rows: [
      ["Farmers market", "09:30", 60, 60, 0, true],
      ["Fix the bike", "11:00", 60, 35, 30, true],
      ["Call Mum", "17:00", 30, 30, 0, true],
    ],
  },
]

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

function parseClock(value: string): number {
  const [hours = "0", minutes = "0"] = value.split(":")
  return Number(hours) * 60 + Number(minutes)
}

function dateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

/** How late a start may be and still count as on time, in minutes. */
const ON_TIME_GRACE = 5

function buildDay(date: Date): ReviewDay {
  const weekdayIndex = date.getDay()
  const template = WEEKDAYS[weekdayIndex] ?? WEEKDAYS[0]!
  const key = dateKey(date)
  const tasks = template.rows.map(([title, start, duration, focused, delay, done], index) => {
    const planned = parseClock(start)
    const status: ReviewStatus =
      delay === null ? "cancelled" : delay > ON_TIME_GRACE ? "delayed" : "on time"
    return {
      id: `${key}-${index}`,
      title,
      start: planned,
      duration,
      focused,
      actualStart: delay === null ? null : planned + delay,
      done,
      status,
    } satisfies ReviewTask
  })
  const weekday = WEEKDAY_NAMES[weekdayIndex] ?? "Sunday"
  return {
    date,
    key,
    weekday,
    short: weekday.slice(0, 3),
    note: template.note,
    tasks,
    planned: tasks.reduce((sum, task) => sum + task.duration, 0),
    focused: tasks.reduce((sum, task) => sum + task.focused, 0),
    done: tasks.filter((task) => task.done).length,
    total: tasks.length,
  }
}

/** The seven days before `today`, oldest first. */
export function buildWeek(today: Date): ReviewDay[] {
  const days: ReviewDay[] = []
  for (let back = 7; back >= 1; back--) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back)
    days.push(buildDay(date))
  }
  return days
}

/** Sums over a review week. */
export function weekTotals(days: readonly ReviewDay[]): ReviewTotals {
  const tasks = days.flatMap((day) => day.tasks)
  let bestDay = days[0]!
  for (const day of days) if (day.focused > bestDay.focused) bestDay = day
  return {
    planned: days.reduce((sum, day) => sum + day.planned, 0),
    focused: days.reduce((sum, day) => sum + day.focused, 0),
    done: days.reduce((sum, day) => sum + day.done, 0),
    total: days.reduce((sum, day) => sum + day.total, 0),
    onTime: tasks.filter((task) => task.status === "on time").length,
    delayed: tasks.filter((task) => task.status === "delayed").length,
    cancelled: tasks.filter((task) => task.status === "cancelled").length,
    bestDay,
  }
}
