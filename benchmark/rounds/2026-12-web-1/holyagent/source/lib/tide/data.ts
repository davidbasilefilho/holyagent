import type {
  FocusSession,
  ReviewDay,
  ReviewTask,
  ReviewTotals,
  Tag,
  TagId,
  Task,
  TideState,
  WeekReview,
  Weekday,
} from "./types"

/** The example content every vision starts from. Everything lives in memory. */

export const TAGS: readonly Tag[] = [
  { id: "deep", label: "Deep work" },
  { id: "admin", label: "Admin" },
  { id: "meeting", label: "Meeting" },
  { id: "personal", label: "Personal" },
  { id: "learning", label: "Learning" },
]

export const TAG_IDS: readonly TagId[] = TAGS.map((tag) => tag.id)

export function tagLabel(id: TagId): string {
  return TAGS.find((tag) => tag.id === id)?.label ?? id
}

/** The timeline covers the whole day so a focus session shows at any hour. */
export const DAY_START_MIN = 0
export const DAY_END_MIN = 24 * 60
/** Where a timeline opens when the clock is not yet known (before hydration). */
export const DEFAULT_VIEW_MIN = 7 * 60
/** Drags, moves and resizes snap to this many minutes. */
export const SNAP_MIN = 15
export const MIN_ESTIMATE = 15
export const MAX_ESTIMATE = 8 * 60
/** Suggested lengths for a new or edited task. */
export const ESTIMATE_OPTIONS: readonly number[] = [15, 30, 45, 60, 90, 120, 180, 240]

const MINUTE = 60_000

function task(
  id: string,
  title: string,
  tag: TagId,
  estimate: number,
  start: number | null,
  extra: { readonly done?: boolean; readonly focusedMin?: number; readonly notes?: string } = {},
): Task {
  return {
    id,
    title,
    notes: extra.notes ?? "",
    tag,
    estimate,
    start,
    done: extra.done ?? false,
    focusedMs: (extra.focusedMin ?? 0) * MINUTE,
  }
}

const h = (hours: number, minutes = 0) => hours * 60 + minutes

export const INITIAL_TASKS: readonly Task[] = [
  task("t1", "Morning pages", "personal", 30, h(7, 30), { done: true, focusedMin: 25 }),
  task("t2", "Inbox and Slack triage", "admin", 30, h(8, 30), {
    done: true,
    focusedMin: 35,
    notes: "Answer Lena about the launch date.",
  }),
  task("t3", "Draft Q1 roadmap", "deep", 120, h(9, 30), {
    focusedMin: 40,
    notes: "Three themes, one page each. Share with the team by Thursday.",
  }),
  task("t4", "Design sync with Mara", "meeting", 45, h(12, 0)),
  task("t5", "Lunch walk", "personal", 45, h(13, 0)),
  task("t6", "Review onboarding PR", "deep", 60, h(14, 0), { notes: "Focus on the empty states." }),
  task("t7", "1:1 with Jonah", "meeting", 30, h(16, 0)),
  task("t8", "Expense report", "admin", 20, null),
  task("t9", "Read: Shape Up, chapter 3", "learning", 40, null),
  task("t10", "Fix flaky checkout test", "deep", 90, null, {
    notes: "Fails about one run in ten on CI.",
  }),
  task("t11", "Book the dentist", "personal", 15, null),
  task("t12", "Prepare retro notes", "admin", 30, null),
]

/** Focus already done today, before the page opened. */
export const INITIAL_SESSIONS: readonly FocusSession[] = [
  { id: "s1", taskId: "t1", startMin: h(7, 32), endMin: h(7, 57) },
  { id: "s2", taskId: "t2", startMin: h(8, 30), endMin: h(9, 5) },
  { id: "s3", taskId: "t3", startMin: h(9, 35), endMin: h(10, 15) },
]

export const INITIAL_STATE: TideState = {
  tasks: INITIAL_TASKS,
  sessions: INITIAL_SESSIONS,
  timer: null,
  nextId: 100,
}

/* The weekly review: last week, Monday to Sunday. */

type Row = readonly [
  title: string,
  tag: TagId,
  start: number,
  estimate: number,
  focusedMin: number,
  done: boolean,
]

function day(
  weekday: Weekday,
  label: string,
  mood: ReviewDay["mood"],
  note: string,
  rows: readonly Row[],
): ReviewDay {
  const tasks: ReviewTask[] = rows.map(([title, tag, start, estimate, focusedMin, done]) => ({
    title,
    tag,
    start,
    estimate,
    focusedMin,
    done,
  }))
  const focusedByTag = { deep: 0, admin: 0, meeting: 0, personal: 0, learning: 0 }
  for (const item of tasks) focusedByTag[item.tag] += item.focusedMin
  return {
    weekday,
    label,
    tasks,
    plannedMin: tasks.reduce((sum, item) => sum + item.estimate, 0),
    focusedMin: tasks.reduce((sum, item) => sum + item.focusedMin, 0),
    tasksPlanned: tasks.length,
    tasksDone: tasks.filter((item) => item.done).length,
    focusedByTag,
    mood,
    note,
  }
}

const DAYS: readonly ReviewDay[] = [
  day("Mon", "Monday", 4, "Clean start; the roadmap outline came together.", [
    ["Morning pages", "personal", h(7, 30), 30, 30, true],
    ["Inbox and Slack triage", "admin", h(8, 30), 30, 25, true],
    ["Roadmap outline", "deep", h(9, 0), 120, 115, true],
    ["Team standup", "meeting", h(11, 30), 15, 15, true],
    ["Pricing page copy", "deep", h(13, 30), 90, 80, true],
    ["Vendor invoices", "admin", h(15, 30), 30, 20, true],
    ["Read: Designing Data-Intensive Apps", "learning", h(16, 30), 45, 30, false],
  ]),
  day("Tue", "Tuesday", 3, "Too many small things; deep work got split up.", [
    ["Inbox and Slack triage", "admin", h(8, 30), 30, 40, true],
    ["Checkout refactor", "deep", h(9, 15), 150, 95, false],
    ["Team standup", "meeting", h(11, 45), 15, 15, true],
    ["Hiring loop: interview", "meeting", h(13, 0), 60, 60, true],
    ["Write interview feedback", "admin", h(14, 15), 30, 30, true],
    ["Checkout refactor, part 2", "deep", h(15, 0), 90, 50, false],
    ["Gym", "personal", h(18, 0), 60, 0, false],
    ["Plan Wednesday", "admin", h(19, 15), 15, 10, true],
  ]),
  day("Wed", "Wednesday", 5, "Best day: two long blocks and the refactor shipped.", [
    ["Morning pages", "personal", h(7, 30), 30, 30, true],
    ["Checkout refactor: finish", "deep", h(8, 30), 150, 170, true],
    ["Team standup", "meeting", h(11, 30), 15, 15, true],
    ["Write release notes", "deep", h(13, 30), 60, 55, true],
    ["Course: TypeScript generics", "learning", h(15, 0), 60, 60, true],
    ["Inbox and Slack triage", "admin", h(16, 30), 30, 20, true],
  ]),
  day("Thu", "Thursday", 2, "Meeting day. Little focus, but planning landed.", [
    ["Inbox and Slack triage", "admin", h(8, 30), 30, 30, true],
    ["Quarterly planning", "meeting", h(9, 30), 120, 120, true],
    ["Team standup", "meeting", h(11, 45), 15, 15, true],
    ["Design review", "meeting", h(13, 30), 60, 60, true],
    ["Onboarding flow spec", "deep", h(15, 0), 90, 25, false],
    ["Call the bank", "personal", h(16, 45), 15, 0, false],
    ["Expense report", "admin", h(17, 0), 20, 0, false],
    ["Read: Shape Up, chapter 2", "learning", h(20, 30), 30, 20, false],
  ]),
  day("Fri", "Friday", 4, "Caught up and closed the week with a short review.", [
    ["Inbox and Slack triage", "admin", h(8, 30), 30, 25, true],
    ["Onboarding flow spec", "deep", h(9, 0), 120, 110, true],
    ["Team standup", "meeting", h(11, 30), 15, 15, true],
    ["Pair on the search bug", "deep", h(13, 0), 60, 70, true],
    ["Call the bank", "personal", h(14, 30), 15, 10, true],
    ["Weekly review", "admin", h(16, 0), 30, 30, true],
    ["Read: Shape Up, chapter 2", "learning", h(16, 45), 30, 0, false],
  ]),
  day("Sat", "Saturday", 5, "Slow morning, long run, a little reading.", [
    ["Long run", "personal", h(9, 0), 60, 65, true],
    ["Read: Shape Up, chapter 2", "learning", h(15, 0), 30, 30, true],
  ]),
  day("Sun", "Sunday", 3, "Rest day. Skipped the plan, which was the plan.", [
    ["Plan next week", "admin", h(18, 0), 30, 0, false],
  ]),
]

function totalsOf(days: readonly ReviewDay[]): ReviewTotals {
  return {
    plannedMin: days.reduce((sum, item) => sum + item.plannedMin, 0),
    focusedMin: days.reduce((sum, item) => sum + item.focusedMin, 0),
    tasksPlanned: days.reduce((sum, item) => sum + item.tasksPlanned, 0),
    tasksDone: days.reduce((sum, item) => sum + item.tasksDone, 0),
  }
}

function weekByTag(days: readonly ReviewDay[]): Record<TagId, number> {
  const result = { deep: 0, admin: 0, meeting: 0, personal: 0, learning: 0 }
  for (const item of days) for (const id of TAG_IDS) result[id] += item.focusedByTag[id]
  return result
}

export const WEEK_REVIEW: WeekReview = {
  title: "Last week",
  days: DAYS,
  totals: totalsOf(DAYS),
  previous: { plannedMin: 1920, focusedMin: 1385, tasksPlanned: 38, tasksDone: 27 },
  focusedByTag: weekByTag(DAYS),
  topTasks: DAYS.flatMap((item) => item.tasks)
    .toSorted((a, b) => b.focusedMin - a.focusedMin)
    .slice(0, 5),
  streakDays: 5,
}
