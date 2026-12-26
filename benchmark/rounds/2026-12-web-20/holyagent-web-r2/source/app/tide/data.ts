/**
 * The example content every vision shares. It lives in memory only: a reload brings it back as it
 * was, set around the hour the page is opened at, so the day always has a past and a future.
 */

/** The kinds of task, in the order every vision lists them. */
export const CATEGORIES = [
  { id: "making", name: "Making" },
  { id: "people", name: "People" },
  { id: "errands", name: "Errands" },
  { id: "home", name: "Home" },
  { id: "health", name: "Health" },
] as const

export type CategoryId = (typeof CATEGORIES)[number]["id"]

export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** How long the task is planned to take, in minutes, always a multiple of {@link STEP}. */
  readonly minutes: number
  /** When the task starts, in minutes after midnight, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** The time already focused on the task, in seconds, without the session that is running. */
  readonly focused: number
}

/** A stretch of the day that was spent focused on a task, in minutes after midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** A task of a past day, as the weekly review shows it. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  /** Minutes focused on it. */
  readonly focused: number
  readonly done: boolean
}

/** Tasks start and last in steps of this many minutes. */
export const STEP = 15

export const DAY_END = 24 * 60

const USUAL_DAY_START = 6 * 60

/** The first minute of the day that is shown: six o'clock, or earlier for someone up before it. */
export const dayStartAt = (minute: number) =>
  Math.min(USUAL_DAY_START, Math.floor(minute / 60) * 60)

interface ScheduledSeed {
  readonly title: string
  readonly category: CategoryId
  readonly minutes: number
  /** The start, in minutes after the start of the task that is current when the page opens. */
  readonly offset: number
}

const SCHEDULED: ReadonlyArray<ScheduledSeed> = [
  { title: "Read the survey notes", category: "making", minutes: 45, offset: -180 },
  { title: "Team check-in", category: "people", minutes: 30, offset: -120 },
  { title: "Pay the studio rent", category: "errands", minutes: 15, offset: -45 },
  { title: "Draft the harbour report", category: "making", minutes: 90, offset: 0 },
  { title: "Walk with Inés", category: "people", minutes: 45, offset: 120 },
  { title: "Review Omar’s sketches", category: "making", minutes: 60, offset: 180 },
  { title: "Swim", category: "health", minutes: 45, offset: 285 },
]

const WAITING: ReadonlyArray<Omit<ScheduledSeed, "offset">> = [
  { title: "Outline the spring workshop", category: "making", minutes: 60 },
  { title: "Fix the kitchen tap", category: "home", minutes: 30 },
  { title: "Book the train to Porto", category: "errands", minutes: 15 },
  { title: "Reply to Priya", category: "people", minutes: 15 },
  { title: "Stretch", category: "health", minutes: 30 },
  { title: "Sort the photo shelf", category: "home", minutes: 45 },
]

const CURRENT = 3
const EARLIEST = 180
const LATEST = 330

/** The example day as it stands at `minute`: what lies behind is done, one task is under way. */
export const exampleDay = (minute: number) => {
  const dayStart = dayStartAt(minute)
  const anchor = Math.min(
    Math.max(Math.floor(minute / STEP) * STEP - 45, dayStart + EARLIEST),
    DAY_END - LATEST,
  )
  const sessions: Array<Session> = []
  const scheduled = SCHEDULED.map((seed, index): Task => {
    const start = anchor + seed.offset
    const over = start + seed.minutes <= minute && index !== CURRENT
    const underWay = index === CURRENT && minute - start >= 40
    const focused = over ? Math.round(seed.minutes * 0.9) : underWay ? 38 : 0
    const id = `task-${index + 1}`
    if (focused > 0) sessions.push({ taskId: id, from: start, to: start + focused })
    return {
      id,
      title: seed.title,
      category: seed.category,
      minutes: seed.minutes,
      start,
      done: over,
      focused: focused * 60,
    }
  })
  const waiting = WAITING.map((seed, index): Task => ({
    ...seed,
    id: `task-${SCHEDULED.length + index + 1}`,
    start: null,
    done: false,
    focused: 0,
  }))
  return { dayStart, sessions, tasks: [...scheduled, ...waiting], current: `task-${CURRENT + 1}` }
}

const past = (
  title: string,
  category: CategoryId,
  start: number,
  minutes: number,
  focused: number,
  done = true,
): PastTask => ({ title, category, start: start * 60, minutes, focused, done })

/** One past day for each day of the week, Sunday first, as `Date.getDay` counts them. */
export const PAST_DAYS: ReadonlyArray<ReadonlyArray<PastTask>> = [
  [
    past("Long walk on the pier", "health", 10, 90, 85),
    past("Cook for the week", "home", 16, 60, 50),
    past("Call Mum", "people", 18.5, 30, 0, false),
  ],
  [
    past("Plan the week", "making", 8.5, 30, 25),
    past("Survey the north quay", "making", 9.5, 120, 110),
    past("Team check-in", "people", 12, 30, 30),
    past("Invoice the council", "errands", 14, 45, 20),
    past("Draft two maps", "making", 15.25, 90, 45, false),
  ],
  [
    past("Redraw the depth chart", "making", 8.5, 150, 140),
    past("Lunch with Tomás", "people", 12.5, 60, 60),
    past("Answer the post", "errands", 14, 30, 30),
    past("Colour study", "making", 15, 90, 80),
    past("Swim", "health", 18, 45, 40),
  ],
  [
    past("Dentist", "health", 9, 45, 45),
    past("Printer’s proofs", "making", 10.5, 90, 30, false),
    past("Client call", "people", 13, 45, 45),
    past("Tax papers", "errands", 15, 60, 15, false),
  ],
  [
    past("Write the tide notes", "making", 8, 120, 105),
    past("Review with Omar", "people", 10.5, 45, 40),
    past("Collect the prints", "errands", 12, 30, 25),
    past("Lay out the poster", "making", 14, 120, 95),
    past("Mend the bike", "home", 17.5, 30, 0, false),
    past("Stretch", "health", 19, 15, 15),
  ],
  [
    past("Finish the poster", "making", 8.5, 135, 135),
    past("Studio tidy", "home", 11.5, 30, 20),
    past("Team check-in", "people", 13, 30, 30),
    past("Send the poster", "errands", 14, 15, 15),
    past("Sketch the workshop", "making", 15, 75, 60),
    past("Swim", "health", 18, 45, 45),
  ],
  [
    past("Market run", "errands", 9.5, 45, 40),
    past("Paint the hallway", "home", 11, 120, 90),
    past("Coffee with Priya", "people", 16, 60, 60),
  ],
]
