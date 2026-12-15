/**
 * Tide's shared, in-memory example content. Every vision starts from this module, so
 * all five show the same day and the same week and can be compared side by side.
 * Nothing here talks to a server: the state lives in the page for as long as it is open.
 */

/** The kind of a task, which each vision may show with its own color or mark. */
export type TaskTag = "deep" | "meeting" | "admin" | "personal" | "learning"

export const TAGS: readonly TaskTag[] = ["deep", "meeting", "admin", "personal", "learning"]

export const TAG_LABELS: Readonly<Record<TaskTag, string>> = {
  deep: "Deep work",
  meeting: "Meeting",
  admin: "Admin",
  personal: "Personal",
  learning: "Learning",
}

/** A task on today's plan. Times are minutes since midnight, durations are minutes. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly notes: string
  readonly tag: TaskTag
  /** The planned length in minutes. */
  readonly durationMin: number
  /** The start in minutes since midnight, or null while the task is unscheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus logged on the task in finished sessions (the running one excluded). */
  readonly focusedSec: number
}

/** A finished focus session today, drawn on the timeline where it happened. */
export interface FocusSession {
  readonly id: string
  readonly taskId: string
  /** Minutes since midnight when the session started. */
  readonly startMin: number
  readonly durationSec: number
}

/** The first and last minute a timeline shows by default: 07:00 to 22:00. */
export const DAY_START_MIN = 7 * 60
export const DAY_END_MIN = 22 * 60
/** The grid a dragged or keyboard-placed task snaps to. */
export const SNAP_MIN = 15

export const DURATION_CHOICES: readonly number[] = [15, 30, 45, 60, 90, 120]

export const EXAMPLE_TASKS: readonly Task[] = [
  {
    id: "t-pages",
    title: "Morning pages",
    notes: "Three pages, longhand, before email.",
    tag: "personal",
    durationMin: 30,
    start: 7 * 60 + 30,
    done: true,
    focusedSec: 28 * 60,
  },
  {
    id: "t-standup",
    title: "Team standup",
    notes: "Share the roadmap draft status.",
    tag: "meeting",
    durationMin: 15,
    start: 9 * 60 + 30,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-roadmap",
    title: "Draft Q1 roadmap",
    notes: "Outline the three bets, then the risks for each.",
    tag: "deep",
    durationMin: 90,
    start: 10 * 60,
    done: false,
    focusedSec: 20 * 60,
  },
  {
    id: "t-walk",
    title: "Lunch walk",
    notes: "Loop around the park, no phone.",
    tag: "personal",
    durationMin: 45,
    start: 12 * 60 + 30,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-prs",
    title: "Review design PRs",
    notes: "Two from Ana, one from Theo.",
    tag: "admin",
    durationMin: 60,
    start: 14 * 60,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-read",
    title: "Read “Shape Up”, chapter 4",
    notes: "",
    tag: "learning",
    durationMin: 30,
    start: 16 * 60 + 30,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-email",
    title: "Reply to Maya about the offsite",
    notes: "Dates and the budget question.",
    tag: "admin",
    durationMin: 15,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-copy",
    title: "Fix onboarding copy",
    notes: "Steps 2 and 3 read as jargon.",
    tag: "deep",
    durationMin: 45,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-oneone",
    title: "Prepare 1:1 notes for Sam",
    notes: "",
    tag: "meeting",
    durationMin: 30,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-dentist",
    title: "Book the dentist",
    notes: "",
    tag: "personal",
    durationMin: 15,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-course",
    title: "Typography course, lesson 6",
    notes: "Vertical rhythm.",
    tag: "learning",
    durationMin: 60,
    start: null,
    done: false,
    focusedSec: 0,
  },
]

/** Focus already logged this morning, so the timeline shows a trail from the start. */
export const EXAMPLE_SESSIONS: readonly FocusSession[] = [
  { id: "s-pages", taskId: "t-pages", startMin: 7 * 60 + 31, durationSec: 28 * 60 },
]

// ---------------------------------------------------------------------------
// The weekly review: the seven days before today, made up but plausible.
// ---------------------------------------------------------------------------

/** A block of focus on one day of the past week. */
export interface FocusBlock {
  readonly startMin: number
  readonly durationMin: number
  readonly tag: TaskTag
}

/** One day of the past week. */
export interface ReviewDay {
  /** Short weekday name, Monday first. */
  readonly day: string
  /** Full weekday name, for labels and screen readers. */
  readonly dayLong: string
  readonly plannedMin: number
  readonly focusedMin: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  /** Energy as the person rated it at the end of the day, 1 to 5. */
  readonly energy: 1 | 2 | 3 | 4 | 5
  /** A one-line note the person wrote at the end of the day. */
  readonly note: string
  readonly blocks: readonly FocusBlock[]
}

export const REVIEW_WEEK: readonly ReviewDay[] = [
  {
    day: "Mon",
    dayLong: "Monday",
    plannedMin: 360,
    focusedMin: 302,
    tasksPlanned: 8,
    tasksDone: 7,
    energy: 4,
    note: "Strong start; roadmap research done.",
    blocks: [
      { startMin: 8 * 60 + 30, durationMin: 95, tag: "deep" },
      { startMin: 11 * 60, durationMin: 30, tag: "meeting" },
      { startMin: 13 * 60 + 30, durationMin: 82, tag: "deep" },
      { startMin: 15 * 60 + 30, durationMin: 50, tag: "admin" },
      { startMin: 17 * 60, durationMin: 45, tag: "learning" },
    ],
  },
  {
    day: "Tue",
    dayLong: "Tuesday",
    plannedMin: 390,
    focusedMin: 268,
    tasksPlanned: 9,
    tasksDone: 6,
    energy: 3,
    note: "Meetings ran over in the afternoon.",
    blocks: [
      { startMin: 9 * 60, durationMin: 70, tag: "deep" },
      { startMin: 10 * 60 + 30, durationMin: 60, tag: "meeting" },
      { startMin: 13 * 60, durationMin: 90, tag: "meeting" },
      { startMin: 16 * 60, durationMin: 48, tag: "admin" },
    ],
  },
  {
    day: "Wed",
    dayLong: "Wednesday",
    plannedMin: 330,
    focusedMin: 341,
    tasksPlanned: 7,
    tasksDone: 7,
    energy: 5,
    note: "No-meeting day. Best focus of the week.",
    blocks: [
      { startMin: 8 * 60, durationMin: 120, tag: "deep" },
      { startMin: 10 * 60 + 30, durationMin: 75, tag: "deep" },
      { startMin: 14 * 60, durationMin: 96, tag: "deep" },
      { startMin: 16 * 60 + 30, durationMin: 50, tag: "learning" },
    ],
  },
  {
    day: "Thu",
    dayLong: "Thursday",
    plannedMin: 380,
    focusedMin: 236,
    tasksPlanned: 9,
    tasksDone: 5,
    energy: 2,
    note: "Slept badly; moved two tasks to Friday.",
    blocks: [
      { startMin: 9 * 60 + 30, durationMin: 55, tag: "admin" },
      { startMin: 11 * 60, durationMin: 45, tag: "meeting" },
      { startMin: 14 * 60, durationMin: 76, tag: "deep" },
      { startMin: 16 * 60, durationMin: 60, tag: "admin" },
    ],
  },
  {
    day: "Fri",
    dayLong: "Friday",
    plannedMin: 300,
    focusedMin: 254,
    tasksPlanned: 8,
    tasksDone: 7,
    energy: 4,
    note: "Caught up and shipped the copy fixes.",
    blocks: [
      { startMin: 8 * 60 + 30, durationMin: 80, tag: "deep" },
      { startMin: 10 * 60 + 30, durationMin: 30, tag: "meeting" },
      { startMin: 13 * 60, durationMin: 84, tag: "deep" },
      { startMin: 15 * 60, durationMin: 60, tag: "admin" },
    ],
  },
  {
    day: "Sat",
    dayLong: "Saturday",
    plannedMin: 90,
    focusedMin: 75,
    tasksPlanned: 3,
    tasksDone: 3,
    energy: 4,
    note: "Course lesson and errands.",
    blocks: [
      { startMin: 10 * 60, durationMin: 45, tag: "learning" },
      { startMin: 15 * 60, durationMin: 30, tag: "personal" },
    ],
  },
  {
    day: "Sun",
    dayLong: "Sunday",
    plannedMin: 45,
    focusedMin: 30,
    tasksPlanned: 2,
    tasksDone: 1,
    energy: 3,
    note: "Planned the week ahead.",
    blocks: [{ startMin: 18 * 60, durationMin: 30, tag: "personal" }],
  },
]

/** The week before the reviewed one, for "compared with last week" figures. */
export const PREVIOUS_WEEK_TOTALS = {
  plannedMin: 1920,
  focusedMin: 1388,
  tasksPlanned: 44,
  tasksDone: 33,
} as const

/** Totals of a review week. */
export interface WeekTotals {
  readonly plannedMin: number
  readonly focusedMin: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  readonly focusByTag: Readonly<Record<TaskTag, number>>
  /** The day with the most focus. */
  readonly bestDay: ReviewDay
}

export function weekTotals(week: readonly ReviewDay[] = REVIEW_WEEK): WeekTotals {
  const focusByTag: Record<TaskTag, number> = {
    deep: 0,
    meeting: 0,
    admin: 0,
    personal: 0,
    learning: 0,
  }
  let plannedMin = 0
  let focusedMin = 0
  let tasksPlanned = 0
  let tasksDone = 0
  let bestDay = week[0] ?? REVIEW_WEEK[0]
  for (const day of week) {
    plannedMin += day.plannedMin
    focusedMin += day.focusedMin
    tasksPlanned += day.tasksPlanned
    tasksDone += day.tasksDone
    for (const block of day.blocks) focusByTag[block.tag] += block.durationMin
    if (bestDay === undefined || day.focusedMin > bestDay.focusedMin) bestDay = day
  }
  if (bestDay === undefined) throw new Error("The review week has no days.")
  return { plannedMin, focusedMin, tasksPlanned, tasksDone, focusByTag, bestDay }
}
