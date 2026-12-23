/** The kinds of task Tide knows. Every vision draws them its own way, always with the name in words. */
export const CATEGORIES = [
  { id: "work", name: "Work" },
  { id: "home", name: "Home" },
  { id: "health", name: "Health" },
  { id: "people", name: "People" },
  { id: "learning", name: "Learning" },
] as const

export type CategoryId = (typeof CATEGORIES)[number]["id"]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

/** One thing to do. Times are minutes since midnight; focus is kept in seconds. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, a multiple of {@link STEP}. */
  readonly minutes: number
  /** Where it sits on today's timeline, or null while it waits. */
  readonly start: number | null
  /** Seconds of focus logged so far. */
  readonly focused: number
  readonly done: boolean
}

/** The part of a task a person types in. */
export type Draft = Pick<Task, "title" | "category" | "minutes" | "start">

/** The timeline's grid, in minutes. */
export const STEP = 15
export const DAY_START = 6 * 60
export const DAY_END = 24 * 60
export const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 },
  (_, index) => DAY_START / 60 + index,
)
export const MAX_MINUTES = 240

/**
 * The time the example day opens at, in seconds since midnight. The plan below is written around
 * it: the morning is behind, one task is under way and the rest is ahead. The clock runs on from
 * here in real time.
 */
export const EXAMPLE_NOW = (10 * 60 + 20) * 60

const minute = 60

export const TODAY: ReadonlyArray<Task> = [
  {
    id: "run",
    title: "Run along the harbour",
    category: "health",
    minutes: 45,
    start: 7 * 60,
    focused: 45 * minute,
    done: true,
  },
  {
    id: "landlord",
    title: "Answer the landlord",
    category: "home",
    minutes: 30,
    start: 8 * 60 + 30,
    focused: 22 * minute,
    done: true,
  },
  {
    id: "budget",
    title: "Draft the spring budget",
    category: "work",
    minutes: 75,
    start: 10 * 60,
    focused: 14 * minute + 20,
    done: false,
  },
  {
    id: "lunch",
    title: "Lunch with Ines",
    category: "people",
    minutes: 60,
    start: 12 * 60 + 30,
    focused: 0,
    done: false,
  },
  {
    id: "signup",
    title: "Review the signup flow",
    category: "work",
    minutes: 90,
    start: 14 * 60,
    focused: 0,
    done: false,
  },
  {
    id: "dentist",
    title: "Call the dentist",
    category: "health",
    minutes: 15,
    start: 16 * 60 + 15,
    focused: 0,
    done: false,
  },
  {
    id: "stew",
    title: "Cook the lentil stew",
    category: "home",
    minutes: 45,
    start: 18 * 60 + 30,
    focused: 0,
    done: false,
  },
  {
    id: "notes",
    title: "Write up the interview notes",
    category: "work",
    minutes: 45,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "train",
    title: "Book the train to see Mum",
    category: "people",
    minutes: 15,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "piano",
    title: "Practise the piano piece",
    category: "learning",
    minutes: 30,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "basil",
    title: "Repot the basil",
    category: "home",
    minutes: 15,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "chapters",
    title: "Read two chapters on tides",
    category: "learning",
    minutes: 60,
    start: null,
    focused: 0,
    done: false,
  },
]

/** An earlier task: title, category, start, planned minutes, focused minutes, done. */
type Past = readonly [string, CategoryId, number, number, number, boolean]

/** The six days before today, oldest first. */
const PAST: ReadonlyArray<ReadonlyArray<Past>> = [
  [
    ["Plan the quarter", "work", 540, 90, 84, true],
    ["Swim at the baths", "health", 720, 45, 45, true],
    ["Write the release note", "work", 810, 60, 41, true],
    ["Fix the kitchen tap", "home", 990, 30, 0, false],
    ["Spanish exercises", "learning", 1140, 30, 26, true],
  ],
  [
    ["Read the research summary", "work", 525, 60, 58, true],
    ["Sketch the signup flow", "work", 600, 120, 117, true],
    ["Lunch with Teo", "people", 750, 60, 60, true],
    ["Interview two readers", "work", 840, 90, 88, true],
    ["Stretch", "health", 1020, 15, 15, true],
    ["Practise scales", "learning", 1170, 30, 24, true],
  ],
  [
    ["Sort the invoices", "work", 570, 60, 22, true],
    ["Review the pricing page", "work", 660, 75, 31, false],
    ["Pick up the parcel", "home", 780, 30, 12, true],
    ["Prepare the workshop", "work", 870, 90, 35, false],
    ["Call Grandad", "people", 1110, 30, 30, true],
  ],
  [
    ["Run the workshop", "work", 540, 120, 120, true],
    ["Write up the workshop", "work", 690, 60, 52, true],
    ["Walk with Noor", "people", 795, 45, 45, true],
    ["Answer the support queue", "work", 900, 60, 44, true],
    ["Clean the bike", "home", 1050, 30, 28, true],
    ["Read about sea charts", "learning", 1200, 45, 40, true],
  ],
  [
    ["Buy groceries", "home", 600, 45, 45, true],
    ["Long run", "health", 690, 75, 71, true],
    ["Practise the piano piece", "learning", 960, 30, 18, true],
  ],
  [
    ["Breakfast with Mum", "people", 570, 60, 60, true],
    ["Repair the coat", "home", 720, 45, 20, false],
    ["Read about moon phases", "learning", 930, 60, 55, true],
    ["Prepare the week", "home", 1080, 30, 25, true],
  ],
]

/** One day of the weekly review. */
export interface Day {
  readonly date: Date
  readonly today: boolean
  readonly tasks: ReadonlyArray<Task>
}

/** The past week: the six days before `today` from the example data, then today as it stands now. */
export const weekOf = (today: Date, tasks: ReadonlyArray<Task>): ReadonlyArray<Day> => {
  const past = PAST.map((day, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() - (PAST.length - index))
    return {
      date,
      today: false,
      tasks: day.map(([title, category, start, minutes, focused, done], position) => ({
        id: `past-${index}-${position}`,
        title,
        category,
        start,
        minutes,
        focused: focused * minute,
        done,
      })),
    }
  })
  return [...past, { date: today, today: true, tasks }]
}
