/** The example content of Tide. Every vision reads it from here, so they can be compared. */

export type CategoryId = "deep" | "meeting" | "admin" | "home" | "health"

export const CATEGORIES: ReadonlyArray<{ readonly id: CategoryId; readonly label: string }> = [
  { id: "deep", label: "Deep work" },
  { id: "meeting", label: "Meetings" },
  { id: "admin", label: "Admin" },
  { id: "home", label: "Home" },
  { id: "health", label: "Health" },
]

export const categoryLabel = (id: CategoryId) =>
  CATEGORIES.find((category) => category.id === id)?.label ?? id

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** The planned length. */
  readonly minutes: number
  /** Minutes after midnight, or null while the task waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Seconds of focus so far. */
  readonly focused: number
}

type Row = readonly [start: number | null, minutes: number, category: CategoryId, title: string]

const TODAY: ReadonlyArray<Row> = [
  [420, 45, "health", "Morning run"],
  [510, 30, "admin", "Clear the inbox"],
  [555, 90, "deep", "Draft the launch brief"],
  [660, 45, "meeting", "Design review with Mira"],
  [780, 75, "deep", "Rewrite the onboarding copy"],
  [900, 30, "admin", "Call the accountant"],
  [975, 45, "meeting", "Sprint planning"],
  [1110, 60, "home", "Cook dinner for four"],
]

const WAITING: ReadonlyArray<Row> = [
  [null, 60, "deep", "Outline the team talk"],
  [null, 15, "admin", "Book the dentist"],
  [null, 30, "meeting", "Catch up with Jonas"],
  [null, 15, "home", "Water the plants"],
  [null, 45, "health", "Stretch and foam roll"],
  [null, 30, "admin", "Sort the receipts"],
]

/** How much of its plan each finished example task was focused, so they are not all equal. */
const SHARES = [0.95, 0.8, 1, 0.9, 0.85, 1, 0.75, 1]

/**
 * The example day as it stands at `minute`: what has ended is done, and the task that is on now, or
 * comes next, has been started already so that its progress shows.
 */
export const exampleDay = (minute: number) => {
  const open = TODAY.findIndex(([start, minutes]) => (start ?? 0) + minutes > minute)
  const current = open === -1 ? TODAY.length - 1 : open
  const tasks = [...TODAY, ...WAITING].map(([start, minutes, category, title], index): Task => {
    const done = index < current
    const share = done ? (SHARES[index] ?? 1) : index === current ? 0.3 : 0
    return {
      id: `t${index + 1}`,
      title,
      category,
      minutes,
      start,
      done,
      focused: Math.round(minutes * 60 * share),
    }
  })
  return { tasks, current: `t${current + 1}` }
}

/** A task of a past day; `focused` is in minutes. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number | null
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

type PastRow = readonly [
  start: number,
  minutes: number,
  focused: number,
  done: boolean,
  category: CategoryId,
  title: string,
]

const PAST: ReadonlyArray<ReadonlyArray<PastRow>> = [
  [
    [450, 45, 40, true, "health", "Swim"],
    [540, 90, 85, true, "deep", "Sketch the launch page"],
    [660, 45, 45, true, "meeting", "Team check-in"],
    [810, 60, 50, true, "deep", "Write the release notes"],
    [960, 30, 0, false, "admin", "Renew the car insurance"],
    [1110, 60, 55, true, "home", "Cook for the week"],
  ],
  [
    [480, 30, 30, true, "admin", "Clear the inbox"],
    [525, 120, 70, true, "deep", "Prototype the week view"],
    [720, 60, 60, true, "meeting", "Interview with Priya"],
    [840, 90, 20, false, "deep", "Rework the pricing page"],
    [960, 45, 40, true, "meeting", "Budget review"],
    [1080, 45, 0, false, "health", "Yoga class"],
    [1200, 45, 30, true, "home", "Fix the bike light"],
  ],
  [
    [420, 45, 45, true, "health", "Morning run"],
    [540, 120, 115, true, "deep", "Rework the pricing page"],
    [690, 30, 25, true, "admin", "Pay the invoices"],
    [780, 90, 90, true, "deep", "Test the prototype"],
    [930, 45, 40, true, "meeting", "Design critique"],
    [1110, 45, 45, true, "home", "Dinner with Ana"],
  ],
  [
    [510, 30, 15, true, "admin", "Answer support mail"],
    [570, 90, 45, false, "deep", "Plan the user study"],
    [690, 60, 60, true, "meeting", "Quarterly planning"],
    [840, 60, 0, false, "deep", "Write the study script"],
    [1020, 30, 30, true, "home", "Pick up the parcel"],
  ],
  [
    [420, 45, 0, false, "health", "Morning run"],
    [540, 90, 90, true, "deep", "Write the study script"],
    [660, 45, 45, true, "meeting", "One to one with Sam"],
    [780, 75, 60, true, "deep", "Recruit five testers"],
    [900, 45, 35, true, "admin", "File the expenses"],
    [1080, 30, 30, true, "home", "Repot the basil"],
    [1170, 60, 45, true, "health", "Evening swim"],
  ],
  [
    [600, 60, 55, true, "home", "Clean the kitchen"],
    [690, 45, 45, true, "health", "Long walk"],
    [840, 60, 30, true, "deep", "Read the study notes"],
    [1020, 45, 0, false, "admin", "Back up the laptop"],
  ],
]

/** The six days before today, oldest first; today completes the week with what happens live. */
export const PAST_DAYS: ReadonlyArray<ReadonlyArray<PastTask>> = PAST.map((day) =>
  day.map(([start, minutes, focused, done, category, title]) => ({
    title,
    category,
    start,
    minutes,
    focused,
    done,
  })),
)
