import { DAY_END, minutesOf, QUARTER } from "./time"

/** The kinds of task. Each vision gives a kind its own mark, always beside this label. */
export const CATEGORIES = [
  { id: "deep", label: "Deep work" },
  { id: "admin", label: "Admin" },
  { id: "learning", label: "Learning" },
  { id: "health", label: "Health" },
  { id: "home", label: "Home" },
] as const

export type Category = (typeof CATEGORIES)[number]["id"]

export const categoryLabel = (category: Category) =>
  CATEGORIES.find(({ id }) => id === category)?.label ?? category

/** One task. `start` is its minute of the day, or null while it waits to be scheduled. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** Planned length in minutes, a multiple of a quarter hour. */
  readonly duration: number
  readonly start: number | null
  /** Focused time so far, in seconds. */
  readonly focused: number
  readonly done: boolean
}

/** A stretch of the day that was spent focused on a task, in minutes of the day. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

const WAITING: ReadonlyArray<Task> = [
  ["outline", "Outline the spring talk", "deep", 60],
  ["read", "Read Thinking in Systems, chapter 4", "learning", 45],
  ["bill", "Pay the power bill", "admin", 15],
  ["stretch", "Stretch and mobility", "health", 30],
  ["bike", "Fix the bike light", "home", 30],
].map(([id, title, category, duration]) => ({
  id: id as string,
  title: title as string,
  category: category as Category,
  duration: duration as number,
  start: null,
  focused: 0,
  done: false,
}))

/** Tasks placed around the present moment, so the day opens on something that is happening. */
const PLACED = [
  { id: "plan", title: "Plan the day", category: "admin", offset: -195, duration: 15, spent: 13 },
  {
    id: "grant",
    title: "Draft the grant",
    category: "deep",
    offset: -165,
    duration: 75,
    spent: 71,
  },
  {
    id: "dentist",
    title: "Call the dentist",
    category: "health",
    offset: -75,
    duration: 15,
    spent: 9,
  },
  {
    id: "slides",
    title: "Prepare the workshop slides",
    category: "deep",
    offset: -15,
    duration: 60,
    spent: 14,
  },
  {
    id: "lesson",
    title: "Practise Portuguese",
    category: "learning",
    offset: 75,
    duration: 45,
    spent: 0,
  },
  {
    id: "review",
    title: "Review Jonas's notes",
    category: "admin",
    offset: 135,
    duration: 30,
    spent: 0,
  },
  {
    id: "plants",
    title: "Water the plants",
    category: "home",
    offset: 180,
    duration: 15,
    spent: 0,
  },
] as const

/** Today's example tasks and the focus already spent on them, as of `now`. */
export const exampleDay = (now: Date, dayStart: number) => {
  const minute = minutesOf(now)
  const quarter = Math.floor(minute / QUARTER) * QUARTER
  const anchor = Math.min(Math.max(quarter, Math.max(dayStart, 360) + 195), DAY_END - 195)
  const sessions: Array<Session> = []
  const placed = PLACED.map(({ offset, spent, ...task }): Task => {
    const start = anchor + offset
    const happened = spent > 0 && start + 1 + spent <= minute
    if (happened) sessions.push({ taskId: task.id, from: start + 1, to: start + 1 + spent })
    return {
      ...task,
      start,
      focused: happened ? spent * 60 : 0,
      done: happened && start + task.duration <= anchor,
    }
  })
  return { tasks: [...placed, ...WAITING], sessions }
}

/** A task of a past day, with its focused time in minutes. */
export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

/** One day of the weekly review. */
export interface DayReview {
  readonly date: Date
  readonly today: boolean
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

type Row = readonly [title: string, Category, hour: number, planned: number, focused: number, 0 | 1]

/** Example tasks for a past day by weekday, Sunday first. */
const PAST: ReadonlyArray<ReadonlyArray<Row>> = [
  [
    ["Long run by the river", "health", 9, 75, 75, 1],
    ["Meal prep", "home", 11.5, 60, 45, 1],
    ["Sketch the garden beds", "home", 15, 45, 0, 0],
  ],
  [
    ["Plan the week", "admin", 8.5, 30, 30, 1],
    ["Grant: write the budget", "deep", 9.25, 120, 105, 1],
    ["Answer the inbox", "admin", 13, 45, 45, 1],
    ["Portuguese lesson", "learning", 15, 45, 30, 1],
    ["Swim", "health", 18, 60, 0, 0],
  ],
  [
    ["Workshop storyboard", "deep", 9, 90, 90, 1],
    ["Interview notes", "deep", 11, 75, 60, 1],
    ["Expense report", "admin", 14, 30, 30, 1],
    ["Strength session", "health", 17.5, 45, 45, 1],
    ["Read about feedback loops", "learning", 20, 45, 30, 1],
  ],
  [
    ["Grant: first draft", "deep", 9, 120, 60, 0],
    ["Team check-in", "admin", 11.5, 30, 30, 1],
    ["Book the workshop room", "admin", 14, 15, 15, 1],
    ["Yoga", "health", 18, 45, 0, 0],
  ],
  [
    ["Grant: second draft", "deep", 8.5, 120, 120, 1],
    ["Workshop exercises", "deep", 11, 60, 60, 1],
    ["Portuguese lesson", "learning", 14, 45, 45, 1],
    ["Call the landlord", "admin", 15.5, 15, 15, 1],
    ["Fix the kitchen shelf", "home", 18, 45, 30, 1],
    ["Evening walk", "health", 20, 30, 30, 1],
  ],
  [
    ["Edit the interviews", "deep", 9, 90, 75, 1],
    ["Invoice two clients", "admin", 11, 30, 30, 1],
    ["Slides: rough outline", "deep", 13.5, 60, 30, 0],
    ["Climbing", "health", 17, 90, 90, 1],
  ],
  [
    ["Market and groceries", "home", 10, 60, 60, 1],
    ["Read on the balcony", "learning", 14, 60, 45, 1],
    ["Bike to the lake", "health", 16, 90, 90, 1],
  ],
]

const sum = (tasks: ReadonlyArray<PastTask>, of: "planned" | "focused") =>
  tasks.reduce((total, task) => total + task[of], 0)

export const reviewOf = (
  date: Date,
  today: boolean,
  tasks: ReadonlyArray<PastTask>,
): DayReview => ({
  date,
  today,
  tasks,
  planned: sum(tasks, "planned"),
  focused: sum(tasks, "focused"),
  done: tasks.filter(({ done }) => done).length,
})

/** The six days before `now`, oldest first. */
export const exampleWeek = (now: Date): ReadonlyArray<DayReview> =>
  [6, 5, 4, 3, 2, 1].map((ago) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago)
    const rows = PAST[date.getDay()] ?? []
    return reviewOf(
      date,
      false,
      rows.map(([title, category, hour, planned, focused, done]) => ({
        title,
        category,
        start: hour * 60,
        planned,
        focused,
        done: done === 1,
      })),
    )
  })
