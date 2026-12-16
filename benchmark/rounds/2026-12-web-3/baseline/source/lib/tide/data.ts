/**
 * Tide's example content, shared by every vision. Everything lives in memory: no server, no network.
 *
 * Times on the timeline are minutes since local midnight (0 to 1440). Durations are minutes.
 */

/** The kinds of task Tide knows about. Each vision picks its own colour for each. */
export type TagId = "deep" | "meet" | "admin" | "life"

export interface Tag {
  readonly id: TagId
  /** The name shown to people, in sentence case. */
  readonly label: string
}

export const TAGS: readonly Tag[] = [
  { id: "deep", label: "Deep work" },
  { id: "meet", label: "Meeting" },
  { id: "admin", label: "Admin" },
  { id: "life", label: "Personal" },
]

export const TAG_LABEL: Readonly<Record<TagId, string>> = {
  deep: "Deep work",
  meet: "Meeting",
  admin: "Admin",
  life: "Personal",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly notes: string
  readonly tag: TagId
  /** Planned length, in minutes. */
  readonly duration: number
  /** Start on today's timeline, in minutes since midnight, or `null` while unscheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Focus time already banked on this task, in seconds (not counting a session that is running). */
  readonly focusedSec: number
}

/** A finished focus session, drawn on the timeline where it happened. */
export interface FocusSession {
  readonly id: string
  readonly taskId: string
  /** When it began, in minutes since midnight. */
  readonly startMin: number
  /** How long it ran, in seconds. */
  readonly seconds: number
}

/** The slice of the day every timeline shows by default. Visions may scroll to show the rest. */
export const DAY_START = 6 * 60
export const DAY_END = 23 * 60
export const MINUTES_IN_DAY = 24 * 60

/** The step that dragging and arrow keys snap to, in minutes. */
export const SNAP = 15

/** Durations offered when adding or editing a task. */
export const DURATION_CHOICES: readonly number[] = [15, 30, 45, 60, 90, 120, 180]

export const SEED_TASKS: readonly Task[] = [
  {
    id: "t-review-prs",
    title: "Review pull requests",
    notes: "Two from the payments team, one docs fix.",
    tag: "admin",
    duration: 45,
    start: 8 * 60 + 30,
    done: true,
    focusedSec: 41 * 60,
  },
  {
    id: "t-launch-brief",
    title: "Write the launch brief",
    notes: "Audience, promise, three proof points. Keep it to one page.",
    tag: "deep",
    duration: 90,
    start: 9 * 60 + 30,
    done: false,
    focusedSec: 26 * 60,
  },
  {
    id: "t-design-sync",
    title: "Design sync with Maya",
    notes: "Bring the onboarding sketches.",
    tag: "meet",
    duration: 30,
    start: 11 * 60 + 30,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-lunch-walk",
    title: "Lunch and a walk",
    notes: "",
    tag: "life",
    duration: 45,
    start: 12 * 60 + 30,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-prototype",
    title: "Prototype the onboarding flow",
    notes: "Start from the empty state. Test on a phone before lunch tomorrow.",
    tag: "deep",
    duration: 120,
    start: 14 * 60,
    done: false,
    focusedSec: 0,
  },
  {
    id: "t-support",
    title: "Reply to support threads",
    notes: "",
    tag: "admin",
    duration: 30,
    start: 16 * 60 + 30,
    done: false,
    focusedSec: 0,
  },
  {
    id: "u-sprint",
    title: "Plan next sprint",
    notes: "Pull the top ten from the backlog and size them.",
    tag: "deep",
    duration: 60,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "u-dentist",
    title: "Call the dentist",
    notes: "Ask about a Thursday morning slot.",
    tag: "life",
    duration: 15,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "u-expenses",
    title: "File the expense report",
    notes: "",
    tag: "admin",
    duration: 30,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "u-research",
    title: "Read the research digest",
    notes: "",
    tag: "deep",
    duration: 45,
    start: null,
    done: false,
    focusedSec: 0,
  },
  {
    id: "u-one-on-one",
    title: "Prepare the 1:1 with Sam",
    notes: "",
    tag: "meet",
    duration: 20,
    start: null,
    done: false,
    focusedSec: 0,
  },
]

export const SEED_SESSIONS: readonly FocusSession[] = [
  { id: "s-1", taskId: "t-review-prs", startMin: 8 * 60 + 32, seconds: 41 * 60 },
  { id: "s-2", taskId: "t-launch-brief", startMin: 9 * 60 + 35, seconds: 26 * 60 },
]

/* ------------------------------------------------------------------------------------------------
 * The weekly review: the seven days before today, Monday to Sunday, made up but plausible.
 * ---------------------------------------------------------------------------------------------- */

export interface ReviewDay {
  /** Short weekday name, for tight layouts. */
  readonly short: string
  /** Full weekday name. */
  readonly name: string
  /** Minutes planned on the timeline. */
  readonly plannedMin: number
  /** Minutes spent in focus sessions. */
  readonly focusedMin: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  readonly sessions: number
  /** Focused minutes in each hour from 06:00 to 22:00 (17 entries, index 0 is 06:00). */
  readonly hourly: readonly number[]
  /** Focused minutes per kind of task. */
  readonly byTag: Readonly<Record<TagId, number>>
  /** One line about the day, as someone might jot it down. */
  readonly note: string
}

/** The first hour covered by `ReviewDay.hourly`. */
export const REVIEW_FIRST_HOUR = 6

export const REVIEW_WEEK: readonly ReviewDay[] = [
  {
    short: "Mon",
    name: "Monday",
    plannedMin: 390,
    focusedMin: 312,
    tasksPlanned: 8,
    tasksDone: 7,
    sessions: 9,
    hourly: [0, 0, 0, 38, 55, 50, 20, 0, 42, 55, 34, 18, 0, 0, 0, 0, 0],
    byTag: { deep: 184, meet: 46, admin: 64, life: 18 },
    note: "Clean start. Finished the pricing draft before lunch.",
  },
  {
    short: "Tue",
    name: "Tuesday",
    plannedMin: 420,
    focusedMin: 268,
    tasksPlanned: 9,
    tasksDone: 6,
    sessions: 8,
    hourly: [0, 0, 0, 25, 48, 30, 0, 0, 20, 45, 50, 35, 15, 0, 0, 0, 0],
    byTag: { deep: 130, meet: 78, admin: 45, life: 15 },
    note: "Three meetings broke up the morning.",
  },
  {
    short: "Wed",
    name: "Wednesday",
    plannedMin: 360,
    focusedMin: 334,
    tasksPlanned: 7,
    tasksDone: 7,
    sessions: 10,
    hourly: [0, 0, 22, 50, 58, 55, 25, 0, 40, 52, 32, 0, 0, 0, 0, 0, 0],
    byTag: { deep: 226, meet: 30, admin: 48, life: 30 },
    note: "Best day of the week. Early start paid off.",
  },
  {
    short: "Thu",
    name: "Thursday",
    plannedMin: 450,
    focusedMin: 241,
    tasksPlanned: 10,
    tasksDone: 5,
    sessions: 7,
    hourly: [0, 0, 0, 0, 35, 40, 30, 0, 0, 38, 45, 33, 20, 0, 0, 0, 0],
    byTag: { deep: 96, meet: 92, admin: 38, life: 15 },
    note: "Overplanned. Two tasks moved to Friday.",
  },
  {
    short: "Fri",
    name: "Friday",
    plannedMin: 330,
    focusedMin: 287,
    tasksPlanned: 7,
    tasksDone: 6,
    sessions: 8,
    hourly: [0, 0, 0, 30, 52, 48, 15, 0, 45, 50, 32, 15, 0, 0, 0, 0, 0],
    byTag: { deep: 168, meet: 40, admin: 54, life: 25 },
    note: "Shipped the onboarding fixes. Short afternoon.",
  },
  {
    short: "Sat",
    name: "Saturday",
    plannedMin: 120,
    focusedMin: 95,
    tasksPlanned: 3,
    tasksDone: 3,
    sessions: 3,
    hourly: [0, 0, 0, 0, 0, 30, 35, 0, 0, 0, 30, 0, 0, 0, 0, 0, 0],
    byTag: { deep: 30, meet: 0, admin: 20, life: 45 },
    note: "Errands and a long read.",
  },
  {
    short: "Sun",
    name: "Sunday",
    plannedMin: 60,
    focusedMin: 40,
    tasksPlanned: 2,
    tasksDone: 1,
    sessions: 1,
    hourly: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 40, 0, 0],
    byTag: { deep: 0, meet: 0, admin: 40, life: 0 },
    note: "Planned the week ahead.",
  },
]

/** Totals for the week before the reviewed one, to compare against. */
export const PREVIOUS_WEEK = {
  plannedMin: 2010,
  focusedMin: 1420,
  tasksPlanned: 44,
  tasksDone: 31,
  sessions: 41,
} as const
