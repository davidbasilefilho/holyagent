/** The example content every vision shows: today's tasks and the past week. Nothing is stored. */

export const CATEGORIES = ["work", "study", "health", "home", "people"] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_NAME: Readonly<Record<Category, string>> = {
  work: "Work",
  study: "Study",
  health: "Health",
  home: "Home",
  people: "People",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** How long the task is planned to take. */
  readonly minutes: number
  /** When it starts, in minutes since midnight, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus spent on it so far. */
  readonly focused: number
}

/** A stretch of focus as it happened, in minutes since midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

const at = (hour: number, minute = 0) => hour * 60 + minute

const TODAY: ReadonlyArray<Omit<Task, "done" | "focused">> = [
  { id: "swim", title: "Swim at the lido", category: "health", minutes: 45, start: at(7, 30) },
  { id: "grant", title: "Write the grant outline", category: "work", minutes: 90, start: at(9) },
  {
    id: "agent",
    title: "Call the letting agent",
    category: "home",
    minutes: 15,
    start: at(10, 45),
  },
  { id: "walk", title: "Lunch walk with Ines", category: "people", minutes: 45, start: at(12, 45) },
  { id: "verbs", title: "Revise Spanish verbs", category: "study", minutes: 60, start: at(14, 30) },
  { id: "budget", title: "Fix the grant budget", category: "work", minutes: 75, start: at(16) },
  { id: "dinner", title: "Cook dinner", category: "home", minutes: 45, start: at(18, 30) },
  { id: "read", title: "Read two chapters", category: "study", minutes: 45, start: at(20, 30) },
]

const WAITING: ReadonlyArray<Omit<Task, "done" | "focused">> = [
  { id: "marta", title: "Reply to Marta", category: "people", minutes: 15, start: null },
  { id: "workshop", title: "Draft Monday's workshop", category: "work", minutes: 120, start: null },
  { id: "cello", title: "Practise the cello piece", category: "study", minutes: 30, start: null },
  { id: "garden", title: "Sketch the garden beds", category: "home", minutes: 60, start: null },
  { id: "stretch", title: "Stretch and unwind", category: "health", minutes: 30, start: null },
]

/** Focus the example already holds on the task in hand: twelve seconds short of a quarter hour. */
const HEAD_START = 14 * 60 + 48

/**
 * Today as it stands at `now` (minutes since midnight). Tasks whose time has passed are done, all
 * but one call that was missed, and the task in hand, or due within the hour, has had a first quarter hour of
 * focus.
 */
export const exampleDay = (now: number, dayStart: number) => {
  const inHand = TODAY.find((task) => task.start !== null && task.start + task.minutes > now)
  const sessions: Array<Session> = []
  const scheduled = TODAY.map((task): Task => {
    const start = task.start ?? 0
    if (start + task.minutes <= now) {
      if (task.id === "agent") return { ...task, done: false, focused: 0 }
      const focused = Math.max(task.minutes - (task.minutes > 45 ? 10 : 5), 10)
      sessions.push({ taskId: task.id, from: start, to: start + focused })
      return { ...task, done: true, focused: focused * 60 }
    }
    if (task === inHand && task.minutes > STARTED_FROM && start - now <= 60) {
      const from = now - 24
      if (from >= dayStart) sessions.push({ taskId: task.id, from, to: from + HEAD_START / 60 })
      return { ...task, done: false, focused: HEAD_START }
    }
    return { ...task, done: false, focused: 0 }
  })
  const waiting = WAITING.map((task): Task => ({ ...task, done: false, focused: 0 }))
  return { tasks: [...scheduled, ...waiting], sessions }
}

const STARTED_FROM = 30

export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly minutes: number
  /** Minutes of focus it had. */
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly date: Date
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

const past = (
  title: string,
  category: Category,
  start: number,
  minutes: number,
  focused: number,
  done = true,
): PastTask => ({ title, category, start, minutes, focused, done })

/** Seven days, oldest first. */
const PAST: ReadonlyArray<ReadonlyArray<PastTask>> = [
  [
    past("Swim at the lido", "health", at(7, 30), 45, 45),
    past("Interview notes", "work", at(9, 30), 120, 105),
    past("Lunch with Tomás", "people", at(12, 30), 60, 60),
    past("Spanish listening", "study", at(15), 45, 30),
    past("Mend the back gate", "home", at(17), 60, 0, false),
  ],
  [
    past("Plan the site visit", "work", at(9), 90, 90),
    past("Cello lesson", "study", at(11), 60, 60),
    past("Order the paint", "home", at(13), 30, 30),
    past("Edit the interview", "work", at(14), 150, 135),
    past("Call Dad", "people", at(18), 30, 30),
    past("Stretch and unwind", "health", at(20), 30, 30),
  ],
  [
    past("Site visit", "work", at(9), 180, 165),
    past("Invoices", "work", at(13, 30), 45, 15, false),
    past("Physio", "health", at(15, 30), 45, 45),
    past("Cook for Ines", "people", at(18), 90, 75),
  ],
  [
    past("Write the site report", "work", at(8, 30), 150, 150),
    past("Spanish verbs", "study", at(11, 30), 60, 60),
    past("Run by the canal", "health", at(13), 45, 45),
    past("Report figures", "work", at(14, 30), 120, 105),
    past("Paint the hallway", "home", at(17, 30), 90, 75),
  ],
  [
    past("Swim at the lido", "health", at(7, 30), 45, 45),
    past("Team review", "work", at(10), 60, 45),
    past("Grant reading", "work", at(11, 30), 90, 30, false),
    past("Theory chapter", "study", at(15), 60, 0, false),
    past("Drinks with Marta", "people", at(19), 90, 90),
  ],
  [
    past("Market and groceries", "home", at(9, 30), 60, 60),
    past("Second coat in the hallway", "home", at(11), 120, 105),
    past("Cello practice", "study", at(15), 45, 45),
    past("Cinema with Tomás", "people", at(19), 120, 120),
  ],
  [
    past("Long walk", "health", at(10), 90, 90),
    past("Plan the week", "work", at(17), 30, 30),
    past("Read two chapters", "study", at(20), 60, 45),
  ],
]

/** The seven days before `today`, oldest first, each with its totals in minutes. */
export const pastWeek = (today: Date): ReadonlyArray<PastDay> =>
  PAST.map((tasks, index) => ({
    date: new Date(today.getFullYear(), today.getMonth(), today.getDate() - PAST.length + index),
    tasks,
    planned: tasks.reduce((sum, task) => sum + task.minutes, 0),
    focused: tasks.reduce((sum, task) => sum + task.focused, 0),
    done: tasks.filter((task) => task.done).length,
  }))

/** The totals of a week. */
export const weekTotals = (days: ReadonlyArray<PastDay>) => ({
  planned: days.reduce((sum, day) => sum + day.planned, 0),
  focused: days.reduce((sum, day) => sum + day.focused, 0),
  done: days.reduce((sum, day) => sum + day.done, 0),
  tasks: days.reduce((sum, day) => sum + day.tasks.length, 0),
})

/** Minutes of focus in each category over a week, most first. */
export const focusByCategory = (days: ReadonlyArray<PastDay>) =>
  CATEGORIES.map((category) => ({
    category,
    focused: days
      .flatMap((day) => day.tasks)
      .filter((task) => task.category === category)
      .reduce((sum, task) => sum + task.focused, 0),
  })).toSorted((a, b) => b.focused - a.focused)
