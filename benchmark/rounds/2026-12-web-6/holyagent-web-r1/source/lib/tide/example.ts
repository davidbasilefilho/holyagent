/**
 * The example content of all five visions: one day of an illustrator, and the week before it. The
 * day opens at a fixed moment and its clock runs on from there, so the plan always makes sense.
 */
import { CATEGORY_IDS, type CategoryId, type Task, totals } from "./plan"

export const CATEGORY_NAMES: Readonly<Record<CategoryId, string>> = {
  studio: "Studio",
  admin: "Admin",
  errands: "Errands",
  health: "Health",
  learning: "Learning",
}

export const TODAY = {
  weekday: "Tuesday",
  weekdayShort: "Tue",
  day: 22,
  month: "December",
  monthShort: "Dec",
  year: 2026,
  iso: "2026-12-22",
} as const

/** The moment the example day opens, in seconds after midnight: 10:40. */
export const OPENING_TIME = (10 * 60 + 40) * 60

const task = (
  id: string,
  title: string,
  category: CategoryId,
  start: number | null,
  duration: number,
  focusedMinutes = 0,
  done = false,
): Task => ({ id, title, category, start, duration, focused: focusedMinutes * 60, done })

const at = (hour: number, minute = 0) => hour * 60 + minute

export const TODAY_TASKS: ReadonlyArray<Task> = [
  task("swim", "Swim at the harbour baths", "health", at(7), 45, 45, true),
  task("proofs", "Reply to the printer about proofs", "admin", at(8, 30), 30, 26, true),
  task("ink", "Ink the lighthouse spread", "studio", at(10), 90, 33),
  task("lunch", "Lunch walk with Ines", "health", at(12, 30), 45),
  task("call", "Call with the publisher", "admin", at(14), 45),
  task("film", "Pick up film from the lab", "errands", at(16), 30),
  task("portuguese", "Practise Portuguese", "learning", at(19, 30), 45),
  task("scan", "Scan the October sketchbook", "studio", null, 60),
  task("invoice", "Invoice the museum", "admin", null, 30),
  task("ferry", "Book the New Year ferry", "errands", null, 15),
  task("read", "Read about cyanotypes", "learning", null, 45),
  task("stretch", "Stretch shoulders", "health", null, 15),
  task("wrap", "Wrap Lena’s present", "errands", null, 30),
]

/** A task of a past day, with its times in minutes. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly planned: number
  readonly focused: number
  readonly done: boolean
}

export interface PastDay {
  readonly weekday: string
  readonly short: string
  readonly day: number
  readonly tasks: ReadonlyArray<PastTask>
}

const past = (
  title: string,
  category: CategoryId,
  start: number,
  planned: number,
  focused: number,
  done = true,
): PastTask => ({ title, category, start, planned, focused, done })

export const WEEK: ReadonlyArray<PastDay> = [
  {
    weekday: "Monday",
    short: "Mon",
    day: 14,
    tasks: [
      past("Swim at the harbour baths", "health", at(7), 45, 45),
      past("Plan the lighthouse book", "studio", at(9), 90, 82),
      past("Quarterly tax papers", "admin", at(11), 60, 41, false),
      past("Thumbnail pages 4 to 9", "studio", at(13, 30), 120, 104),
      past("Practise Portuguese", "learning", at(19, 30), 45, 30),
    ],
  },
  {
    weekday: "Tuesday",
    short: "Tue",
    day: 15,
    tasks: [
      past("Pencil the harbour spread", "studio", at(9), 150, 141),
      past("Call with the publisher", "admin", at(12), 30, 30),
      past("Finish the tax papers", "admin", at(14), 60, 58),
      past("Collect paper from the mill", "errands", at(16), 45, 45),
      past("Stretch shoulders", "health", at(18), 15, 15),
      past("Practise Portuguese", "learning", at(19, 30), 45, 45),
    ],
  },
  {
    weekday: "Wednesday",
    short: "Wed",
    day: 16,
    tasks: [
      past("Swim at the harbour baths", "health", at(7), 45, 40),
      past("Colour tests for the cover", "studio", at(9, 30), 120, 63, false),
      past("Dentist in the old town", "health", at(13), 60, 60),
      past("Answer the backlog of mail", "admin", at(15), 45, 12, false),
      past("Read about cyanotypes", "learning", at(20), 45, 0, false),
    ],
  },
  {
    weekday: "Thursday",
    short: "Thu",
    day: 17,
    tasks: [
      past("Colour tests for the cover", "studio", at(8, 30), 90, 88),
      past("Pencil the storm spread", "studio", at(10, 30), 120, 117),
      past("Lunch walk with Ines", "health", at(13), 45, 45),
      past("Send the cover for review", "admin", at(14, 30), 30, 28),
      past("Ink test on the new paper", "studio", at(15, 30), 90, 76),
      past("Practise Portuguese", "learning", at(19, 30), 45, 40),
    ],
  },
  {
    weekday: "Friday",
    short: "Fri",
    day: 18,
    tasks: [
      past("Swim at the harbour baths", "health", at(7), 45, 45),
      past("Ink the harbour spread", "studio", at(9), 180, 158),
      past("Post the signed prints", "errands", at(13), 30, 30),
      past("Update the print shop", "admin", at(14), 60, 34, false),
      past("Life drawing class", "learning", at(18, 30), 90, 90),
    ],
  },
  {
    weekday: "Saturday",
    short: "Sat",
    day: 19,
    tasks: [
      past("Market and groceries", "errands", at(10), 60, 55),
      past("Sketch at the ferry pier", "studio", at(14), 90, 71),
      past("Mend the bike light", "errands", at(16, 30), 30, 0, false),
    ],
  },
  {
    weekday: "Sunday",
    short: "Sun",
    day: 20,
    tasks: [
      past("Long walk to the point", "health", at(10, 30), 120, 120),
      past("Read about cyanotypes", "learning", at(16), 60, 38),
    ],
  },
]

export const WEEK_RANGE = { first: 14, last: 20, month: "December" } as const

/** The totals of each past day, in the order of the week. */
export const WEEK_TOTALS = WEEK.map((day) => ({ ...day, ...totals(day.tasks) }))

/** The totals of the whole past week. */
export const WEEK_SUM = totals(WEEK.flatMap((day) => day.tasks))

/** Focused and planned minutes of the week by category, most focused first. */
export const WEEK_CATEGORIES = CATEGORY_IDS.map((id) => ({
  id,
  name: CATEGORY_NAMES[id],
  ...totals(WEEK.flatMap((day) => day.tasks).filter((entry) => entry.category === id)),
})).sort((a, b) => b.focused - a.focused)
