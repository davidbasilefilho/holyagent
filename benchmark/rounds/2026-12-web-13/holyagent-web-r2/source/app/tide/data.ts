/** The kinds of task Tide knows. Each vision draws them its own way, always with a second cue. */
export type CategoryId = "deep" | "meeting" | "admin" | "health" | "home"

export const CATEGORIES: ReadonlyArray<{ readonly id: CategoryId; readonly name: string }> = [
  { id: "deep", name: "Deep work" },
  { id: "meeting", name: "Meeting" },
  { id: "admin", name: "Admin" },
  { id: "health", name: "Health" },
  { id: "home", name: "Home" },
]

const CATEGORY_NAMES: Readonly<Record<CategoryId, string>> = {
  deep: "Deep work",
  meeting: "Meeting",
  admin: "Admin",
  health: "Health",
  home: "Home",
}

export const categoryName = (id: CategoryId) => CATEGORY_NAMES[id]

/** A task: `start` is minutes since midnight, or null while it waits; `focused` is in seconds. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  readonly start: number | null
  readonly focused: number
  readonly done: boolean
}

/** The hours a day can hold, in minutes since midnight, and the step a task moves in. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const STEP = 15

/** The longest and shortest task, in minutes. */
export const MIN_MINUTES = STEP
export const MAX_MINUTES = 240

/**
 * The example day. The date and the time the clock starts at are part of the example, so every
 * visit opens on the same believable morning; the clock runs on from there.
 */
export const TODAY = {
  weekday: "Wednesday",
  weekdayShort: "Wed",
  day: 23,
  month: "December",
  monthShort: "Dec",
  year: 2026,
  iso: "2026-12-23",
  clockStart: (10 * 60 + 24) * 60,
} as const

const at = (hours: number, minutes = 0) => hours * 60 + minutes

const task = (
  id: string,
  title: string,
  category: CategoryId,
  minutes: number,
  start: number | null,
  focusedMinutes = 0,
  done = false,
): Task => ({ id, title, category, minutes, start, focused: focusedMinutes * 60, done })

/** What the example day opens with: eight tasks on the timeline and six waiting. */
export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  task("run", "Morning run", "health", 45, at(7), 45, true),
  task("email", "Answer email", "admin", 30, at(8, 15), 26, true),
  task("brief", "Write the launch brief", "deep", 75, at(8, 45), 68, true),
  task("review", "Review pull requests", "deep", 45, at(10), 12),
  task("design", "Design review", "meeting", 60, at(11)),
  task("lunch", "Lunch with Ines", "home", 60, at(12, 30)),
  task("prototype", "Prototype the onboarding", "deep", 90, at(14)),
  task("dentist", "Call the dentist", "health", 15, at(16)),
  task("report", "Draft the quarterly report", "deep", 120, null),
  task("priya", "One-to-one with Priya", "meeting", 30, null),
  task("train", "Book the train to Porto", "admin", 15, null),
  task("stretch", "Stretch and mobility", "health", 30, null),
  task("plants", "Water the plants", "home", 15, null),
  task("invoices", "File the invoices", "admin", 45, null),
]

/** The task shown in the timer when the day opens: the one planned for that moment. */
export const FIRST_SELECTED = "review"

/** One task of a past day, with its planned and its focused minutes. */
export interface PastTask {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly id: string
  readonly weekday: string
  readonly short: string
  readonly day: number
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

type Row = readonly [
  title: string,
  category: CategoryId,
  start: number,
  planned: number,
  focused: number,
  done: boolean,
]

const pastDay = (id: string, weekday: string, day: number, rows: ReadonlyArray<Row>): PastDay => {
  const tasks = rows.map(([title, category, start, planned, focused, done], index) => ({
    id: `${id}-${index}`,
    title,
    category,
    start,
    planned,
    focused,
    done,
  }))
  return {
    id,
    weekday,
    short: weekday.slice(0, 3),
    day,
    tasks,
    planned: tasks.reduce((sum, entry) => sum + entry.planned, 0),
    focused: tasks.reduce((sum, entry) => sum + entry.focused, 0),
    done: tasks.filter((entry) => entry.done).length,
  }
}

/** Last week, Monday to Sunday. */
export const WEEK: ReadonlyArray<PastDay> = [
  pastDay("mon", "Monday", 14, [
    ["Plan the week", "admin", at(8, 30), 30, 30, true],
    ["Outline the launch brief", "deep", at(9), 90, 75, true],
    ["Team planning", "meeting", at(11), 60, 60, true],
    ["Fix the sign-up bug", "deep", at(13, 30), 120, 85, false],
    ["Answer email", "admin", at(16), 30, 20, true],
    ["Yoga class", "health", at(18, 30), 60, 60, true],
  ]),
  pastDay("tue", "Tuesday", 15, [
    ["Morning run", "health", at(7), 45, 45, true],
    ["Fix the sign-up bug", "deep", at(9), 120, 115, true],
    ["Interview a customer", "meeting", at(11, 30), 45, 45, true],
    ["Sketch the onboarding", "deep", at(14), 120, 110, true],
    ["Pay the bills", "admin", at(16, 30), 30, 25, true],
    ["Cook for the week", "home", at(18, 30), 75, 70, true],
  ]),
  pastDay("wed", "Wednesday", 16, [
    ["Answer email", "admin", at(8, 30), 45, 40, true],
    ["Design review", "meeting", at(10), 60, 60, true],
    ["Budget meeting", "meeting", at(11, 15), 60, 60, true],
    ["Write the release notes", "deep", at(14), 90, 30, false],
    ["Swim", "health", at(18), 45, 0, false],
  ]),
  pastDay("thu", "Thursday", 17, [
    ["Morning run", "health", at(7), 45, 40, true],
    ["Write the release notes", "deep", at(8, 30), 90, 90, true],
    ["Build the settings page", "deep", at(10, 15), 105, 105, true],
    ["One-to-one with Priya", "meeting", at(13), 30, 30, true],
    ["Test the release", "deep", at(14), 120, 105, true],
    ["Answer email", "admin", at(16, 15), 30, 30, true],
    ["Call Mum", "home", at(19), 30, 30, true],
  ]),
  pastDay("fri", "Friday", 18, [
    ["Ship the release", "deep", at(9), 60, 55, true],
    ["Team retrospective", "meeting", at(10, 30), 45, 45, true],
    ["Review pull requests", "deep", at(11, 30), 60, 40, true],
    ["File expenses", "admin", at(14), 45, 0, false],
    ["Plan the next sprint", "admin", at(15), 60, 35, false],
  ]),
  pastDay("sat", "Saturday", 19, [
    ["Long run", "health", at(9), 75, 75, true],
    ["Food market", "home", at(11), 60, 50, true],
    ["Fix the bike", "home", at(15), 60, 25, false],
  ]),
  pastDay("sun", "Sunday", 20, [
    ["Read a chapter", "home", at(10), 45, 45, true],
    ["Tidy the flat", "home", at(14), 60, 35, true],
  ]),
]

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

/** The figures of the whole week. */
export const WEEK_TOTALS = {
  range: "14 to 20 December",
  planned: sum(WEEK.map((day) => day.planned)),
  focused: sum(WEEK.map((day) => day.focused)),
  done: sum(WEEK.map((day) => day.done)),
  tasks: sum(WEEK.map((day) => day.tasks.length)),
  mostPlanned: Math.max(...WEEK.map((day) => day.planned)),
  mostFocused: Math.max(...WEEK.map((day) => day.focused)),
}

/** Where the week's focus went, most first. */
export const WEEK_CATEGORIES = CATEGORIES.map(({ id, name }) => ({
  id,
  name,
  focused: sum(
    WEEK.flatMap((day) => day.tasks)
      .filter((entry) => entry.category === id)
      .map((entry) => entry.focused),
  ),
})).toSorted((a, b) => b.focused - a.focused)

/** The day with the most focused time. */
export const BEST_DAY = WEEK.reduce((best, day) => (day.focused > best.focused ? day : best))
