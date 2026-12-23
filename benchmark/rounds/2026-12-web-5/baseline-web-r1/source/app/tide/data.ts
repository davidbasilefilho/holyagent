/** The kinds of task, in the order every vision lists them. */
export const CATEGORIES = ["deep", "people", "admin", "health", "home"] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_NAME: Readonly<Record<Category, string>> = {
  deep: "Deep work",
  people: "People",
  admin: "Admin",
  health: "Health",
  home: "Home",
}

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: Category
  /** The planned length in minutes. */
  readonly duration: number
  /** The start in minutes since midnight, or null while the task waits. */
  readonly start: number | null
  readonly done: boolean
  /** The time focused on it so far, in seconds. */
  readonly focused: number
}

/** A day of the week in review. Its tasks are the ones that were planned on it. */
export interface Day {
  readonly id: string
  readonly name: string
  readonly short: string
  readonly date: number
  readonly tasks: ReadonlyArray<Task>
}

/** The example day: Friday 18 September 2026. The clock starts here and runs on. */
export const TODAY = {
  weekday: "Friday",
  short: "Fri",
  date: 18,
  month: "September",
  monthShort: "Sep",
  year: 2026,
} as const

/** The time the example opens at, 10:24, in seconds since midnight. */
export const OPENING_CLOCK = (10 * 60 + 24) * 60

/** The task that is under way when the example opens. */
export const OPENING_TASK = "wall-texts"

/** Today's tasks: ten on the day and six still waiting. */
export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  {
    id: "run",
    title: "Morning run",
    category: "health",
    duration: 45,
    start: 420,
    done: true,
    focused: 45 * 60,
  },
  {
    id: "inbox",
    title: "Clear the inbox",
    category: "admin",
    duration: 30,
    start: 510,
    done: true,
    focused: 20 * 60,
  },
  {
    id: "install",
    title: "Stand-up with the install team",
    category: "people",
    duration: 30,
    start: 555,
    done: true,
    focused: 30 * 60,
  },
  {
    id: OPENING_TASK,
    title: "Draft wall texts for the river room",
    category: "deep",
    duration: 90,
    start: 600,
    done: false,
    focused: 22 * 60,
  },
  {
    id: "framer",
    title: "Call the framing workshop",
    category: "people",
    duration: 30,
    start: 705,
    done: false,
    focused: 0,
  },
  {
    id: "lunch",
    title: "Lunch with Ines",
    category: "people",
    duration: 60,
    start: 750,
    done: false,
    focused: 0,
  },
  {
    id: "loans",
    title: "Check the loan agreements",
    category: "admin",
    duration: 60,
    start: 900,
    done: false,
    focused: 0,
  },
  {
    id: "walkthrough",
    title: "Floor plan walkthrough",
    category: "deep",
    duration: 45,
    start: 990,
    done: false,
    focused: 0,
  },
  {
    id: "swim",
    title: "Swim",
    category: "health",
    duration: 60,
    start: 1080,
    done: false,
    focused: 0,
  },
  {
    id: "dinner",
    title: "Cook dinner with Theo",
    category: "home",
    duration: 45,
    start: 1170,
    done: false,
    focused: 0,
  },
  {
    id: "map-case",
    title: "Sketch the map case",
    category: "deep",
    duration: 90,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "lenders",
    title: "Answer lender emails",
    category: "admin",
    duration: 45,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "paint",
    title: "Choose paint for the west wall",
    category: "deep",
    duration: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "stretch",
    title: "Stretch and walk",
    category: "health",
    duration: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "train",
    title: "Book the train to Porto",
    category: "home",
    duration: 15,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "library",
    title: "Renew the library card",
    category: "admin",
    duration: 15,
    start: null,
    done: false,
    focused: 0,
  },
]

/** One past task: title, category, start, planned minutes, focused minutes and whether it got done. */
type Past = readonly [string, Category, number, number, number, boolean]

const day = (id: string, name: string, date: number, past: ReadonlyArray<Past>): Day => ({
  id,
  name,
  short: name.slice(0, 3),
  date,
  tasks: past.map(([title, category, start, duration, focused, done], index) => ({
    id: `${id}-${index}`,
    title,
    category,
    start,
    duration,
    focused: focused * 60,
    done,
  })),
})

/** The six days before today. Today itself joins them live, so the week always has seven. */
export const PAST_DAYS: ReadonlyArray<Day> = [
  day("sat", "Saturday", 12, [
    ["Market and groceries", "home", 570, 60, 55, true],
    ["Fix the bike brakes", "home", 660, 45, 45, true],
    ["Long swim", "health", 900, 60, 50, true],
    ["Sort travel receipts", "admin", 1020, 45, 0, false],
  ]),
  day("sun", "Sunday", 13, [
    ["Walk along the estuary", "health", 600, 90, 90, true],
    ["Call home", "people", 720, 30, 30, true],
    ["Plan the week", "admin", 1080, 30, 15, true],
  ]),
  day("mon", "Monday", 14, [
    ["Exhibition team meeting", "people", 540, 60, 60, true],
    ["Rewrite the intro panel", "deep", 615, 120, 105, true],
    ["Loan insurance forms", "admin", 795, 60, 45, true],
    ["Object list, second pass", "deep", 870, 90, 60, false],
    ["Yoga", "health", 1080, 60, 60, true],
  ]),
  day("tue", "Tuesday", 15, [
    ["Object list, third pass", "deep", 525, 90, 90, true],
    ["Stand-up with the install team", "people", 630, 30, 30, true],
    ["Caption the ship models", "deep", 675, 120, 120, true],
    ["Coffee with the conservator", "people", 840, 45, 45, true],
    ["Budget check", "admin", 900, 60, 50, true],
    ["Morning run, moved to evening", "health", 1110, 45, 40, true],
    ["Laundry", "home", 1200, 30, 30, true],
  ]),
  day("wed", "Wednesday", 16, [
    ["Lighting test in the river room", "deep", 540, 120, 75, true],
    ["Answer press questions", "people", 690, 45, 30, true],
    ["Order the display cases", "admin", 780, 45, 0, false],
    ["Draft the audio guide", "deep", 855, 90, 20, false],
    ["Swim", "health", 1080, 60, 0, false],
  ]),
  day("thu", "Thursday", 17, [
    ["Draft the audio guide", "deep", 540, 120, 110, true],
    ["Stand-up with the install team", "people", 675, 30, 30, true],
    ["Order the display cases", "admin", 720, 45, 40, true],
    ["Studio visit", "people", 840, 90, 90, true],
    ["Pack the loan crates list", "admin", 945, 45, 20, false],
    ["Fix the kitchen tap", "home", 1140, 45, 45, true],
  ]),
]
