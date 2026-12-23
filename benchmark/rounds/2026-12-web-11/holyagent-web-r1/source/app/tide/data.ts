import type { Category, Session, Task } from "./model"

// The example content every vision shows: one Wednesday and the six days before it. It is fixed, so
// the static pages and the browser agree on it, and it lives in memory only.

/** The example day. The clock starts at 10:24 and runs from there. */
export const TODAY = { weekday: "Wednesday", day: 23, month: "December", year: 2026 } as const
export const NOW_SECONDS = (10 * 60 + 24) * 60

const at = (hour: number, minute = 0) => hour * 60 + minute

const task = (
  id: string,
  title: string,
  category: Category,
  minutes: number,
  start: number | null = null,
  focusedMinutes = 0,
  done = false,
): Task => ({ id, title, category, minutes, start, focused: focusedMinutes * 60, done })

export const EXAMPLE_TASKS: ReadonlyArray<Task> = [
  task("swim", "Swim at the harbour pool", "body", 45, at(6, 45), 45, true),
  task("email", "Answer overnight email", "admin", 30, at(8), 25, true),
  task("poster", "Sketch the ferry poster", "studio", 60, at(9), 55, true),
  task("proposal", "Write the museum proposal", "studio", 90, at(10, 15), 9),
  task("lunch", "Lunch with Amara", "people", 45, at(12, 30)),
  task("proofs", "Check the print proofs", "studio", 45, at(14)),
  task("printer", "Call the printer", "people", 15, at(15, 30)),
  task("soup", "Cook lentil soup", "home", 45, at(18, 15)),
  task("captions", "Draft the map captions", "studio", 60),
  task("invoice", "Invoice the gallery", "admin", 30),
  task("train", "Book train to Porto", "admin", 15),
  task("bike", "Fix the bike light", "home", 30),
  task("stretch", "Stretch by the window", "body", 15),
]

const seconds = (hour: number, minute: number) => at(hour, minute) * 60

export const EXAMPLE_SESSIONS: ReadonlyArray<Session> = [
  { taskId: "swim", start: seconds(6, 45), end: seconds(7, 30) },
  { taskId: "email", start: seconds(8, 2), end: seconds(8, 27) },
  { taskId: "poster", start: seconds(9, 3), end: seconds(9, 58) },
  { taskId: "proposal", start: seconds(10, 15), end: seconds(10, 24) },
]

/** A task of a day that has passed. */
export interface PastTask {
  readonly title: string
  readonly category: Category
  readonly start: number
  readonly minutes: number
  /** The minutes that were spent in focus. */
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly weekday: string
  readonly day: number
  readonly tasks: ReadonlyArray<PastTask>
}

const past = (
  title: string,
  category: Category,
  start: number,
  minutes: number,
  focused: number,
  done = true,
): PastTask => ({ title, category, start, minutes, focused, done })

export const PAST_DAYS: ReadonlyArray<PastDay> = [
  {
    weekday: "Thursday",
    day: 17,
    tasks: [
      past("Run along the quay", "body", at(7), 30, 30),
      past("Cut the linocut blocks", "studio", at(9), 120, 105),
      past("File the VAT return", "admin", at(11, 30), 60, 60),
      past("Crit with the studio", "people", at(14), 90, 75),
      past("Ink the first proofs", "studio", at(16), 60, 20, false),
    ],
  },
  {
    weekday: "Friday",
    day: 18,
    tasks: [
      past("Pull twelve prints", "studio", at(9), 180, 165),
      past("Pack the gallery order", "admin", at(13), 45, 45),
      past("Coffee with Jonas", "people", at(15), 45, 45),
      past("Mend the coat pocket", "home", at(19), 30, 25),
    ],
  },
  {
    weekday: "Saturday",
    day: 19,
    tasks: [
      past("Market and groceries", "home", at(9, 30), 60, 50),
      past("Long swim", "body", at(12), 60, 60),
      past("Sort the paper drawer", "home", at(16), 45, 0, false),
    ],
  },
  {
    weekday: "Sunday",
    day: 20,
    tasks: [
      past("Walk to the lighthouse", "body", at(10), 120, 120),
      past("Call home", "people", at(17), 30, 30),
    ],
  },
  {
    weekday: "Monday",
    day: 21,
    tasks: [
      past("Plan the week", "admin", at(8, 30), 30, 30),
      past("Research the ferry line", "studio", at(9, 30), 90, 70),
      past("Quote for the café menu", "admin", at(11, 30), 45, 45),
      past("Lunch at the archive", "people", at(13), 60, 40),
      past("Thumbnail the poster", "studio", at(15), 120, 60, false),
      past("Yoga", "body", at(18, 30), 45, 0, false),
    ],
  },
  {
    weekday: "Tuesday",
    day: 22,
    tasks: [
      past("Run along the quay", "body", at(7), 30, 30),
      past("Draw the harbour map", "studio", at(9), 150, 140),
      past("Reply to the museum", "admin", at(12), 30, 20),
      past("Colour tests", "studio", at(14), 90, 85),
      past("Dinner with Ines", "people", at(19), 90, 90),
    ],
  },
]
