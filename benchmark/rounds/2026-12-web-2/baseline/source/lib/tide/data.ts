import type { ReviewBlock, ReviewDay, Tag, TagId, Task, TideState } from "./types"

/**
 * The example content every vision shares. Everything lives in memory: the
 * timeline of today, the unscheduled tasks and a made-up past week.
 */

/** The visible span of the day on every timeline, in minutes after midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60

/** The grid that dragging and the keyboard snap to, in minutes. */
export const SNAP_MIN = 15

export const TAGS: readonly Tag[] = [
  { id: "deep", label: "Deep work" },
  { id: "meet", label: "Meetings" },
  { id: "admin", label: "Admin" },
  { id: "learn", label: "Learning" },
  { id: "life", label: "Personal" },
]

export const TAG_LABEL: Readonly<Record<TagId, string>> = {
  deep: "Deep work",
  meet: "Meetings",
  admin: "Admin",
  learn: "Learning",
  life: "Personal",
}

/** Durations offered when adding or editing a task, in minutes. */
export const DURATION_CHOICES = [10, 15, 25, 30, 45, 60, 90, 120] as const

const MIN = 60_000

export const INITIAL_TASKS: readonly Task[] = [
  {
    id: "t-pages",
    title: "Morning pages",
    notes: "Three pages, longhand, no editing.",
    tag: "life",
    durationMin: 30,
    startMin: 8 * 60,
    done: true,
    focusedMs: 28 * MIN,
  },
  {
    id: "t-plan",
    title: "Write the Q1 planning doc",
    notes: "Goals, bets and the three things we will not do.",
    tag: "deep",
    durationMin: 90,
    startMin: 9 * 60,
    done: false,
    focusedMs: 20 * MIN,
  },
  {
    id: "t-standup",
    title: "Team standup",
    notes: "",
    tag: "meet",
    durationMin: 15,
    startMin: 11 * 60,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-prs",
    title: "Review design PRs",
    notes: "Two from Ana, one from Kenji.",
    tag: "admin",
    durationMin: 45,
    startMin: 13 * 60 + 30,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-gym",
    title: "Gym: legs",
    notes: "",
    tag: "life",
    durationMin: 60,
    startMin: 17 * 60 + 30,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-lena",
    title: "Reply to Lena about the offsite",
    notes: "Dates, budget, who books the train.",
    tag: "admin",
    durationMin: 15,
    startMin: null,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-onboarding",
    title: "Sketch the onboarding flow",
    notes: "Paper first. Five screens at most.",
    tag: "deep",
    durationMin: 60,
    startMin: null,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-read",
    title: "Read Shape Up, chapter 3",
    notes: "",
    tag: "learn",
    durationMin: 30,
    startMin: null,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-dentist",
    title: "Book the dentist",
    notes: "",
    tag: "life",
    durationMin: 10,
    startMin: null,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-timer",
    title: "Refactor the timer hook",
    notes: "Split ticking from state.",
    tag: "deep",
    durationMin: 45,
    startMin: null,
    done: false,
    focusedMs: 0,
  },
]

export const INITIAL_STATE: TideState = {
  tasks: INITIAL_TASKS,
  segments: [
    { taskId: "t-pages", startMin: 8 * 60 + 1, endMin: 8 * 60 + 29 },
    { taskId: "t-plan", startMin: 9 * 60 + 4, endMin: 9 * 60 + 24 },
  ],
  focus: null,
}

const h = (hour: number, minute = 0) => hour * 60 + minute
const b = (start: number, end: number, tag: TagId): ReviewBlock => ({
  startMin: start,
  endMin: end,
  tag,
})

const DAYS: readonly Omit<ReviewDay, "focusedMin">[] = [
  {
    day: "Mon",
    dayLong: "Monday",
    daysAgo: 7,
    plannedMin: 360,
    tasksPlanned: 8,
    tasksDone: 7,
    note: "Strong start: the roadmap draft went out before lunch.",
    blocks: [
      b(h(8, 40), h(10, 5), "deep"),
      b(h(10, 30), h(11, 0), "meet"),
      b(h(11, 15), h(12, 10), "deep"),
      b(h(14, 0), h(14, 40), "admin"),
      b(h(15, 10), h(16, 0), "learn"),
    ],
  },
  {
    day: "Tue",
    dayLong: "Tuesday",
    daysAgo: 6,
    plannedMin: 420,
    tasksPlanned: 9,
    tasksDone: 9,
    note: "Every task closed. Two long deep blocks, no meetings after noon.",
    blocks: [
      b(h(7, 50), h(9, 55), "deep"),
      b(h(10, 15), h(10, 45), "admin"),
      b(h(11, 0), h(12, 30), "deep"),
      b(h(13, 30), h(14, 15), "learn"),
      b(h(15, 0), h(16, 20), "deep"),
      b(h(17, 30), h(18, 0), "life"),
    ],
  },
  {
    day: "Wed",
    dayLong: "Wednesday",
    daysAgo: 5,
    plannedMin: 300,
    tasksPlanned: 7,
    tasksDone: 4,
    note: "Meeting-heavy. The planning review ran an hour over.",
    blocks: [
      b(h(9, 0), h(10, 30), "meet"),
      b(h(11, 0), h(11, 25), "admin"),
      b(h(13, 0), h(13, 35), "deep"),
      b(h(16, 30), h(16, 50), "admin"),
    ],
  },
  {
    day: "Thu",
    dayLong: "Thursday",
    daysAgo: 4,
    plannedMin: 390,
    tasksPlanned: 8,
    tasksDone: 6,
    note: "Back on track. Finished the API spec in one sitting.",
    blocks: [
      b(h(8, 30), h(10, 40), "deep"),
      b(h(11, 0), h(11, 30), "meet"),
      b(h(13, 15), h(14, 0), "admin"),
      b(h(14, 20), h(15, 30), "deep"),
      b(h(19, 0), h(19, 30), "learn"),
    ],
  },
  {
    day: "Fri",
    dayLong: "Friday",
    daysAgo: 3,
    plannedMin: 240,
    tasksPlanned: 6,
    tasksDone: 5,
    note: "Short day. Demo went well; inbox at zero by four.",
    blocks: [
      b(h(9, 15), h(10, 30), "deep"),
      b(h(11, 0), h(11, 45), "meet"),
      b(h(14, 0), h(14, 50), "admin"),
      b(h(15, 0), h(15, 25), "learn"),
    ],
  },
  {
    day: "Sat",
    dayLong: "Saturday",
    daysAgo: 2,
    plannedMin: 90,
    tasksPlanned: 3,
    tasksDone: 2,
    note: "Long run, then an hour with the sketchbook.",
    blocks: [b(h(10, 0), h(10, 50), "life"), b(h(16, 0), h(16, 35), "learn")],
  },
  {
    day: "Sun",
    dayLong: "Sunday",
    daysAgo: 1,
    plannedMin: 45,
    tasksPlanned: 2,
    tasksDone: 1,
    note: "Rest day. Planned the week ahead in twenty minutes.",
    blocks: [b(h(18, 0), h(18, 20), "admin")],
  },
]

/** The past week, Monday to Sunday, made up but plausible. */
export const REVIEW_WEEK: readonly ReviewDay[] = DAYS.map((day) => ({
  ...day,
  focusedMin: day.blocks.reduce((sum, block) => sum + block.endMin - block.startMin, 0),
}))

/** Totals of the week before the review, for comparison. */
export const PREVIOUS_WEEK = {
  plannedMin: 1680,
  focusedMin: 1150,
  tasksPlanned: 41,
  tasksDone: 29,
} as const
