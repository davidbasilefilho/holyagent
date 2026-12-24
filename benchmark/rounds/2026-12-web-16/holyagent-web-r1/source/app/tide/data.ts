/** The example content every vision shows: categories, today's tasks and the week that just passed. */

export type CategoryId = "deep" | "people" | "admin" | "home" | "health"

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, a multiple of {@link STEP}. */
  readonly minutes: number
  /** Minutes after midnight, or null while the task waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus spent on the task so far. */
  readonly focused: number
}

/** A task that has a place on the timeline. */
export type PlacedTask = Task & { readonly start: number }

export const CATEGORY_IDS = ["deep", "people", "admin", "home", "health"] as const

export const CATEGORY_LABEL: Readonly<Record<CategoryId, string>> = {
  deep: "Deep work",
  people: "People",
  admin: "Admin",
  home: "Home",
  health: "Health",
}

/** The day runs from six in the morning to midnight, in minutes after midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
/** Everything snaps to a quarter of an hour. */
export const STEP = 15
export const MAX_MINUTES = 240

/** The hours of the day, 6 to 23. */
export const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, i) => DAY_START / 60 + i,
)

type Seed = readonly [title: string, category: CategoryId, minutes: number, start: number | null]

const TODAY: ReadonlyArray<Seed> = [
  ["Morning swim", "health", 45, 7 * 60],
  ["Draft the gallery wall text", "deep", 90, 8 * 60 + 30],
  ["Call the lighting team", "people", 45, 10 * 60 + 15],
  ["Sketch the entrance panel", "deep", 90, 11 * 60 + 15],
  ["Lunch with Ines", "people", 45, 13 * 60],
  ["Send the print quotes", "admin", 30, 15 * 60],
  ["Cook soup for two evenings", "home", 45, 18 * 60 + 30],
  ["Choose photos for the timeline wall", "deep", 60, null],
  ["Reply to the paint supplier", "admin", 15, null],
  ["Read two chapters on signage", "deep", 45, null],
  ["Book the train to Turku", "admin", 15, null],
  ["Repot the fig tree", "home", 30, null],
  ["Walk along the harbour", "health", 30, null],
]

/** How much of its plan a past task got, by its place in the list, so the example is uneven. */
const PAST_SHARE = [1, 0.92, 0.84, 0.9, 1, 0.4, 0.95]

/** Today's example tasks as they stand at `now`: what is over is done, what is on is half way. */
export const seedTasks = (now: number): ReadonlyArray<Task> =>
  TODAY.map(([title, category, minutes, start], index) => {
    const id = `task-${index + 1}`
    const base = { id, title, category, minutes, start }
    if (start === null || now <= start) return { ...base, done: false, focused: 0 }
    if (now < start + minutes)
      return { ...base, done: false, focused: Math.floor((now - start) * 0.8) * 60 }
    const share = PAST_SHARE[index] ?? 1
    return { ...base, done: share > 0.5, focused: Math.round(minutes * share) * 60 }
  })

export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly planned: number
  readonly focused: number
  readonly start: number
  readonly done: boolean
}

export interface PastDay {
  readonly key: string
  /** "Mon" */
  readonly short: string
  /** "Monday" */
  readonly weekday: string
  /** "21 December" */
  readonly date: string
  /** 21 */
  readonly day: number
  readonly tasks: ReadonlyArray<PastTask>
  readonly planned: number
  readonly focused: number
  readonly done: number
}

type PastSeed = readonly [
  title: string,
  category: CategoryId,
  start: number,
  planned: number,
  focused: number,
  done: boolean,
]

/** One example day for each weekday, Sunday first, as `Date.getDay` counts them. */
const WEEKDAYS: ReadonlyArray<ReadonlyArray<PastSeed>> = [
  [
    ["Long walk to the lighthouse", "health", 600, 90, 90, true],
    ["Plan the week", "admin", 960, 30, 25, true],
    ["Mend the wool jumper", "home", 1080, 45, 0, false],
  ],
  [
    ["Outline the opening room", "deep", 540, 120, 105, true],
    ["Team planning", "people", 690, 45, 45, true],
    ["Label the sample prints", "admin", 795, 60, 40, true],
    ["Research harbour maps", "deep", 885, 90, 50, false],
    ["Swim", "health", 1080, 45, 45, true],
  ],
  [
    ["Write the room texts", "deep", 510, 150, 140, true],
    ["Review with Ines", "people", 690, 60, 60, true],
    ["Order the acrylic stands", "admin", 810, 30, 25, true],
    ["Edit the room texts", "deep", 870, 90, 80, true],
    ["Groceries", "home", 1050, 45, 40, true],
    ["Yoga", "health", 1140, 45, 45, true],
  ],
  [
    ["Visit the print shop", "people", 570, 90, 75, true],
    ["Budget check", "admin", 690, 60, 30, true],
    ["Draw the floor plan", "deep", 810, 120, 45, false],
    ["Fix the bike light", "home", 1065, 30, 0, false],
  ],
  [
    ["Draw the floor plan", "deep", 510, 150, 145, true],
    ["Call the city archive", "people", 690, 30, 30, true],
    ["Caption the photographs", "deep", 780, 120, 95, true],
    ["Send the invoices", "admin", 930, 30, 30, true],
    ["Swim", "health", 1080, 45, 40, true],
  ],
  [
    ["Test the light levels", "deep", 540, 90, 80, true],
    ["Lunch with the curators", "people", 720, 60, 60, true],
    ["Clear the inbox", "admin", 810, 45, 40, true],
    ["Rework the captions", "deep", 870, 90, 35, false],
  ],
  [
    ["Market and flowers", "home", 600, 60, 55, true],
    ["Read about tide clocks", "deep", 720, 60, 60, true],
    ["Clean the balcony", "home", 870, 60, 30, true],
    ["Dinner with Mikko", "people", 1110, 120, 120, true],
  ],
]

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0)

/** The seven days that ended yesterday, oldest first. */
export const pastWeek = (today: Date): ReadonlyArray<PastDay> =>
  Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7 + index)
    const tasks = (WEEKDAYS[date.getDay()] ?? []).map(
      ([title, category, start, planned, focused, done]): PastTask => ({
        title,
        category,
        start,
        planned,
        focused,
        done,
      }),
    )
    return {
      key: `${date.getMonth() + 1}-${date.getDate()}`,
      short: date.toLocaleDateString("en-GB", { weekday: "short" }),
      weekday: date.toLocaleDateString("en-GB", { weekday: "long" }),
      date: date.toLocaleDateString("en-GB", { day: "numeric", month: "long" }),
      day: date.getDate(),
      tasks,
      planned: sum(tasks.map((task) => task.planned)),
      focused: sum(tasks.map((task) => task.focused)),
      done: tasks.filter((task) => task.done).length,
    }
  })

export interface WeekTotals {
  readonly planned: number
  readonly focused: number
  readonly done: number
  readonly tasks: number
  /** Focused minutes for each category, most first. */
  readonly byCategory: ReadonlyArray<{ readonly category: CategoryId; readonly focused: number }>
}

export const weekTotals = (week: ReadonlyArray<PastDay>): WeekTotals => ({
  planned: sum(week.map((day) => day.planned)),
  focused: sum(week.map((day) => day.focused)),
  done: sum(week.map((day) => day.done)),
  tasks: sum(week.map((day) => day.tasks.length)),
  byCategory: CATEGORY_IDS.map((category) => ({
    category,
    focused: sum(
      week.flatMap((day) =>
        day.tasks.filter((task) => task.category === category).map((task) => task.focused),
      ),
    ),
  })).toSorted((a, b) => b.focused - a.focused),
})
