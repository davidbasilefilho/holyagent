/** The example content of Tide: one day, a list of waiting tasks and the six days before today. */

/** The first and the last minute of the day a task can be scheduled in, from midnight. */
export const DAY_START = 6 * 60
export const DAY_END = 23 * 60

/** The day is planned in quarters of an hour. */
export const STEP = 15

/** The time the example day opens at, in seconds from midnight. */
export const OPENING = (10 * 60 + 24) * 60

export type CategoryId = "making" | "people" | "admin" | "body" | "home"

export const CATEGORIES: ReadonlyArray<{ readonly id: CategoryId; readonly name: string }> = [
  { id: "making", name: "Making" },
  { id: "people", name: "People" },
  { id: "admin", name: "Admin" },
  { id: "body", name: "Body" },
  { id: "home", name: "Home" },
]

export const categoryName = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? id

export interface Task {
  readonly id: string
  /** The number people can call the task by, in the command line of vision 4. */
  readonly number: number
  readonly title: string
  readonly category: CategoryId
  /** Planned length. */
  readonly minutes: number
  /** Minutes from midnight, or null while the task waits. */
  readonly start: number | null
  /** Seconds of focus so far. */
  readonly focused: number
  readonly done: boolean
}

const at = (hour: number, minute = 0) => hour * 60 + minute

type Seed = readonly [
  title: string,
  category: CategoryId,
  minutes: number,
  start: number | null,
  focusedMinutes: number,
  done: boolean,
]

const SEEDS: ReadonlyArray<Seed> = [
  ["Swim forty lengths", "body", 45, at(7), 45, true],
  ["Answer the harbour council", "admin", 45, at(8, 15), 38, true],
  ["Write the tide pool labels", "making", 90, at(9, 15), 52, false],
  ["Call Mirela about lighting", "people", 30, at(11), 0, false],
  ["Lunch by the water", "body", 45, at(12, 30), 0, false],
  ["Sketch the touch table", "making", 75, at(13, 30), 0, false],
  ["Go through costs with Jonas", "people", 45, at(15, 15), 0, false],
  ["Cook dinner with Ana", "home", 60, at(18, 30), 0, false],
  ["Fix the caption spacing", "making", 30, null, 0, false],
  ["Book the train to Porto", "admin", 15, null, 0, false],
  ["Call grandma", "people", 30, null, 0, false],
  ["Read the accessibility notes", "making", 45, null, 0, false],
  ["Repot the basil", "home", 30, null, 0, false],
  ["Send the studio invoice", "admin", 15, null, 0, false],
]

export const TASKS: ReadonlyArray<Task> = SEEDS.map(
  ([title, category, minutes, start, focusedMinutes, done], index) => ({
    id: `task-${index + 1}`,
    number: index + 1,
    title,
    category,
    minutes,
    start,
    focused: focusedMinutes * 60,
    done,
  }),
)

/** A task of a day that is over. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  /** Minutes of focus. */
  readonly focused: number
  readonly done: boolean
}

type PastSeed = readonly [
  start: number,
  title: string,
  category: CategoryId,
  minutes: number,
  focused: number,
  done: boolean,
]

const PAST_SEEDS: ReadonlyArray<ReadonlyArray<PastSeed>> = [
  // Sunday
  [
    [at(9, 30), "Walk to the lighthouse", "body", 90, 90, true],
    [at(12), "Call the family", "people", 45, 45, true],
    [at(16), "Mend the kitchen shelf", "home", 60, 35, false],
    [at(20), "Plan the week", "admin", 30, 25, true],
  ],
  // Monday
  [
    [at(7), "Swim forty lengths", "body", 45, 45, true],
    [at(9), "Write the entrance panel", "making", 120, 105, true],
    [at(11, 30), "Weekly check-in", "people", 45, 45, true],
    [at(13, 30), "Order the acrylic samples", "admin", 30, 20, true],
    [at(14, 30), "Draw the jellyfish wall", "making", 90, 60, false],
    [at(18, 30), "Wash the curtains", "home", 45, 0, false],
  ],
  // Tuesday
  [
    [at(8, 30), "Draw the jellyfish wall", "making", 120, 120, true],
    [at(11), "Visit the print shop", "people", 60, 60, true],
    [at(13), "Lunch by the water", "body", 45, 45, true],
    [at(14), "Test the touch table", "making", 105, 95, true],
    [at(16), "File the receipts", "admin", 30, 30, true],
    [at(18), "Fix the bike light", "home", 30, 30, true],
  ],
  // Wednesday
  [
    [at(7), "Swim forty lengths", "body", 45, 40, true],
    [at(9), "Rewrite the crab story", "making", 90, 45, false],
    [at(11), "Talk through the budget", "people", 60, 60, true],
    [at(13, 30), "Send the permits", "admin", 45, 45, true],
    [at(15), "Choose the paint", "making", 60, 0, false],
    [at(18, 30), "Cook for the week", "home", 75, 60, true],
  ],
  // Thursday
  [
    [at(8, 30), "Rewrite the crab story", "making", 105, 100, true],
    [at(10, 45), "Meet the marine biologist", "people", 60, 60, true],
    [at(13), "Stretch and walk", "body", 30, 30, true],
    [at(14), "Build the scale model", "making", 120, 90, true],
    [at(17), "Compare two insurers", "admin", 30, 0, false],
  ],
  // Friday
  [
    [at(7), "Swim forty lengths", "body", 45, 45, true],
    [at(9), "Build the scale model", "making", 90, 85, true],
    [at(11), "Show the model to Jonas", "people", 45, 45, true],
    [at(13), "Update the timetable", "admin", 45, 30, true],
    [at(14, 30), "Clear the studio table", "home", 45, 20, false],
  ],
  // Saturday
  [
    [at(10), "Buy fish at the market", "home", 45, 40, true],
    [at(11, 30), "Row with the club", "body", 90, 90, true],
    [at(15), "Paint for an hour", "making", 60, 50, true],
  ],
]

/** The example past days by weekday, Sunday first, so a week always has a quiet weekend. */
export const PAST: ReadonlyArray<ReadonlyArray<PastTask>> = PAST_SEEDS.map((day) =>
  day.map(([start, title, category, minutes, focused, done]) => ({
    start,
    title,
    category,
    minutes,
    focused,
    done,
  })),
)
