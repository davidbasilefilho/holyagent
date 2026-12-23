/** The example content every vision shares: the categories, today's tasks and the past week. */

export const CATEGORY_IDS = ["writing", "meetings", "admin", "health", "home"] as const
export type CategoryId = (typeof CATEGORY_IDS)[number]

export const CATEGORY_NAMES: Readonly<Record<CategoryId, string>> = {
  writing: "Writing",
  meetings: "Meetings",
  admin: "Admin",
  health: "Health",
  home: "Home",
}

/** A task. Times are minutes since midnight; `focused` is in seconds. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly category: CategoryId
  /** Planned length in minutes, a multiple of {@link SLOT}. */
  readonly duration: number
  /** When it is planned to start, or null while it waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  readonly focused: number
}

/** A stretch of the day spent focusing on a task, in seconds since midnight. */
export interface Session {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** The first and last minute of the planned day: 06:00 to 23:00. */
export const DAY_START = 6 * 60
export const DAY_END = 23 * 60
/** Tasks are placed and measured in quarters of an hour. */
export const SLOT = 15

/**
 * The example day opens at 10:24, whatever the time is outside, so there is always a morning behind
 * and an afternoon ahead. The clock runs on from there.
 */
export const OPENING_TIME = (10 * 60 + 24) * 60

const at = (hours: number, minutes = 0) => hours * 60 + minutes

export const TASKS: ReadonlyArray<Task> = [
  {
    id: "run",
    title: "Run along the harbour",
    category: "health",
    duration: 30,
    start: at(7),
    done: true,
    focused: 30 * 60,
  },
  {
    id: "invoices",
    title: "Sort the framing invoices",
    category: "admin",
    duration: 45,
    start: at(8, 15),
    done: true,
    focused: 40 * 60,
  },
  {
    id: "grant",
    title: "Draft the grant application",
    category: "writing",
    duration: 90,
    start: at(9, 30),
    done: false,
    focused: 36 * 60,
  },
  {
    id: "noor",
    title: "Call Noor about the loans",
    category: "meetings",
    duration: 30,
    start: at(11, 15),
    done: false,
    focused: 0,
  },
  {
    id: "lunch",
    title: "Lunch with Ines",
    category: "home",
    duration: 45,
    start: at(12, 30),
    done: false,
    focused: 0,
  },
  {
    id: "plan",
    title: "Walk through the floor plan",
    category: "meetings",
    duration: 60,
    start: at(14),
    done: false,
    focused: 0,
  },
  {
    id: "swim",
    title: "Swim twenty lengths",
    category: "health",
    duration: 45,
    start: at(17, 30),
    done: false,
    focused: 0,
  },
  {
    id: "labels",
    title: "Edit the wall labels",
    category: "writing",
    duration: 60,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "van",
    title: "Book a van for the crates",
    category: "admin",
    duration: 15,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "printer",
    title: "Reply to the print shop",
    category: "admin",
    duration: 30,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "newsletter",
    title: "Outline the spring newsletter",
    category: "writing",
    duration: 45,
    start: null,
    done: false,
    focused: 0,
  },
  {
    id: "plants",
    title: "Repot the kitchen plants",
    category: "home",
    duration: 30,
    start: null,
    done: false,
    focused: 0,
  },
]

export const SESSIONS: ReadonlyArray<Session> = [
  { taskId: "run", from: at(7, 2) * 60, to: at(7, 32) * 60 },
  { taskId: "invoices", from: at(8, 17) * 60, to: at(8, 57) * 60 },
  { taskId: "grant", from: at(9, 38) * 60, to: at(10, 14) * 60 },
]

/** A task of a past day. `focused` is in minutes here. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly duration: number
  readonly focused: number
  readonly done: boolean
}

const past = (
  title: string,
  category: CategoryId,
  start: number,
  duration: number,
  focused: number,
  done: boolean,
): PastTask => ({ title, category, start, duration, focused, done })

/** What a finished day looked like, by day of the week with Sunday first, as `Date` counts them. */
export const PAST_DAYS: ReadonlyArray<ReadonlyArray<PastTask>> = [
  [
    past("Long walk on the dunes", "health", at(9, 30), 90, 90, true),
    past("Mend the garden gate", "home", at(13), 60, 35, false),
    past("Plan the week", "admin", at(19), 30, 25, true),
  ],
  [
    past("Swim twenty lengths", "health", at(7), 45, 45, true),
    past("Write the opening text", "writing", at(9), 120, 95, true),
    past("Team check-in", "meetings", at(11, 30), 30, 30, true),
    past("Order the display glass", "admin", at(13, 30), 45, 20, false),
    past("Edit the artist notes", "writing", at(15), 60, 40, true),
  ],
  [
    past("Run along the harbour", "health", at(7), 30, 30, true),
    past("Finish the opening text", "writing", at(8, 30), 120, 115, true),
    past("Meet the lighting crew", "meetings", at(11), 60, 60, true),
    past("Answer the lenders", "admin", at(13), 45, 45, true),
    past("Draft the press note", "writing", at(14, 30), 90, 80, true),
    past("Cook for the week", "home", at(18), 60, 50, true),
  ],
  [
    past("Budget review", "meetings", at(9), 60, 55, true),
    past("Sign the loan papers", "admin", at(10, 30), 30, 30, true),
    past("Write the catalogue essay", "writing", at(13), 120, 45, false),
    past("Physio", "health", at(16, 30), 45, 45, true),
  ],
  [
    past("Write the catalogue essay", "writing", at(8, 30), 150, 140, true),
    past("Studio visit with Tomas", "meetings", at(12, 30), 90, 90, true),
    past("Chase the shipping quote", "admin", at(15), 30, 30, true),
    past("Swim twenty lengths", "health", at(17, 30), 45, 40, true),
    past("Fix the hallway lamp", "home", at(19, 30), 30, 0, false),
  ],
  [
    past("Proofread the catalogue", "writing", at(9), 120, 90, true),
    past("Call the insurers", "admin", at(11, 30), 45, 45, true),
    past("Hang the first room", "meetings", at(14), 120, 70, false),
    past("Yoga in the hall", "health", at(17), 60, 60, true),
  ],
  [
    past("Market and groceries", "home", at(9, 30), 60, 60, true),
    past("Sketch the spring programme", "writing", at(11, 30), 60, 30, false),
    past("Cycle to the lighthouse", "health", at(15), 90, 85, true),
  ],
]
