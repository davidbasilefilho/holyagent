/** The example content every vision shares: the categories, today's tasks and the week behind. */

export const CATEGORIES = ["deep", "admin", "body", "home", "learn"] as const

export type Category = (typeof CATEGORIES)[number]

/** Each category's name in words, which every vision shows beside its colour, icon or shape. */
export const CATEGORY_NAMES: Readonly<Record<Category, string>> = {
  deep: "Deep work",
  admin: "Admin",
  body: "Health",
  home: "Home",
  learn: "Learning",
}

export interface Task {
  readonly id: string
  /** A short number a person can type or read out, unique in the session. */
  readonly number: number
  readonly title: string
  readonly category: Category
  /** Planned length in minutes, a multiple of {@link STEP}. */
  readonly duration: number
  /** Minutes after midnight, or null while the task waits to be scheduled. */
  readonly start: number | null
  /** Focused time in seconds. */
  readonly focused: number
  readonly done: boolean
}

/** The hours a day is planned in, in minutes after midnight, and the step tasks snap to. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const STEP = 15
export const MAX_DURATION = 240

type Row = readonly [title: string, category: Category, duration: number]

/** Offsets are minutes from the quarter hour the page was opened in, so the day is always midway. */
const TODAY: ReadonlyArray<readonly [offset: number, focusedMinutes: number, ...Row]> = [
  [-180, 54, "Draft the launch note", "deep", 60],
  [-105, 26, "Reply to Priya", "admin", 30],
  [-60, 30, "Walk by the river", "body", 30],
  [-15, 12, "Sketch the onboarding flow", "deep", 75],
  [75, 0, "Pay the studio invoice", "admin", 30],
  [120, 0, "Read two chapters", "learn", 45],
  [195, 0, "Cook the lentil soup", "home", 45],
]

const WAITING: ReadonlyArray<Row> = [
  ["Review Omar’s pull request", "deep", 60],
  ["Water the plants", "home", 15],
  ["Learn ten Finnish verbs", "learn", 45],
  ["Book the dentist", "admin", 15],
  ["Stretch and foam roll", "body", 30],
  ["Plan Saturday’s hike", "home", 30],
]

/** Today's tasks around `now` (minutes after midnight): some behind, one under way, some ahead. */
export const seedTasks = (now: number): ReadonlyArray<Task> => {
  const anchor = Math.min(19 * 60, Math.max(9 * 60, Math.floor(now / STEP) * STEP))
  const today = TODAY.map(([offset, focused, title, category, duration], index): Task => {
    const start = anchor + offset
    const begun = start <= now
    return {
      id: `t${index + 1}`,
      number: index + 1,
      title,
      category,
      duration,
      start,
      focused: begun ? focused * 60 : 0,
      done: begun && focused > 0 && offset + duration <= 0,
    }
  })
  const waiting = WAITING.map(([title, category, duration], index): Task => {
    const number = TODAY.length + index + 1
    return {
      id: `t${number}`,
      number,
      title,
      category,
      duration,
      start: null,
      focused: 0,
      done: false,
    }
  })
  return [...today, ...waiting]
}

export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly planned: number
  /** Focused minutes. */
  readonly focused: number
  readonly done: boolean
}

type PastRow = readonly [
  start: number,
  planned: number,
  focused: number,
  done: 0 | 1,
  category: Category,
  title: string,
]

/** The seven days before today, oldest first. */
const PAST: ReadonlyArray<ReadonlyArray<PastRow>> = [
  [
    [480, 90, 82, 1, "deep", "Outline the pricing page"],
    [600, 30, 30, 1, "admin", "Clear the inbox"],
    [750, 45, 45, 1, "body", "Swim at the harbour pool"],
    [840, 75, 51, 0, "deep", "Prototype the calendar import"],
    [1170, 45, 40, 1, "learn", "Finnish lesson nine"],
  ],
  [
    [510, 120, 112, 1, "deep", "Finish the calendar import"],
    [660, 30, 25, 1, "admin", "Send the monthly accounts"],
    [780, 60, 58, 1, "deep", "Write up the interview with Aino"],
    [930, 30, 30, 1, "home", "Fix the bike light"],
    [1140, 60, 55, 1, "body", "Climbing with Jonas"],
  ],
  [
    [540, 60, 34, 1, "deep", "Rewrite the empty states"],
    [630, 45, 20, 0, "admin", "Compare insurance offers"],
    [810, 60, 0, 0, "learn", "Watch the typography talk"],
    [1080, 45, 45, 1, "home", "Bake rye bread"],
  ],
  [
    [480, 90, 90, 1, "deep", "Write the release plan"],
    [585, 45, 41, 1, "deep", "Pair with Omar on sync"],
    [690, 30, 28, 1, "admin", "Plan the team lunch"],
    [780, 30, 30, 1, "body", "Walk by the river"],
    [870, 90, 77, 1, "deep", "Test the drag handles"],
    [1140, 45, 45, 1, "learn", "Read two chapters"],
  ],
  [
    [540, 90, 64, 1, "deep", "Polish the release plan"],
    [660, 30, 30, 1, "admin", "Reply to the landlord"],
    [840, 60, 38, 0, "deep", "Sketch the widget"],
    [1110, 60, 60, 1, "body", "Climbing with Jonas"],
  ],
  [
    [600, 60, 60, 1, "home", "Clean the balcony"],
    [720, 45, 45, 1, "body", "Long run round the bay"],
    [960, 60, 22, 0, "learn", "Finnish lesson ten"],
  ],
  [
    [630, 45, 45, 1, "home", "Cook for the week"],
    [780, 60, 52, 1, "learn", "Read about tides"],
    [900, 30, 30, 1, "body", "Stretch and foam roll"],
    [1020, 30, 18, 1, "admin", "Plan the week ahead"],
  ],
]

export interface PastDay {
  readonly date: Date
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const total = (tasks: ReadonlyArray<PastTask>, of: (task: PastTask) => number) =>
  tasks.reduce((sum, task) => sum + of(task), 0)

/** The seven days that ended yesterday, with each day's sums. */
export const pastWeek = (today: Date): ReadonlyArray<PastDay> =>
  PAST.map((rows, index) => {
    const tasks = rows.map(([start, planned, focused, done, category, title]): PastTask => ({
      start,
      planned,
      focused,
      done: done === 1,
      category,
      title,
    }))
    return {
      date: new Date(today.getFullYear(), today.getMonth(), today.getDate() - PAST.length + index),
      tasks,
      planned: total(tasks, (task) => task.planned),
      focused: total(tasks, (task) => task.focused),
      done: total(tasks, (task) => (task.done ? 1 : 0)),
    }
  })

/** The week's sums, its fullest day and its focused minutes by category, largest first. */
export const summarizeWeek = (days: ReadonlyArray<PastDay>) => {
  const tasks = days.flatMap((day) => day.tasks)
  return {
    planned: total(tasks, (task) => task.planned),
    focused: total(tasks, (task) => task.focused),
    done: total(tasks, (task) => (task.done ? 1 : 0)),
    tasks: tasks.length,
    best: days.reduce((best, day) => (day.focused > best.focused ? day : best)),
    categories: CATEGORIES.map((category) => ({
      category,
      focused: total(
        tasks.filter((task) => task.category === category),
        (task) => task.focused,
      ),
    })).toSorted((one, other) => other.focused - one.focused),
  }
}
