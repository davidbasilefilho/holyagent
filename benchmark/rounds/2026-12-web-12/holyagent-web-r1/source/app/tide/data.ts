import {
  type Icon,
  IconBarbell,
  IconHome,
  IconMail,
  IconPencil,
  IconUsers,
} from "@tabler/icons-react"

import type { CategoryId, PastDay, PastTask, Session, Task } from "./model"

// The example content every vision shows: one Wednesday that starts at 10:24 when a page opens and
// then runs in real time, and the week before it. Nothing is stored or fetched.

/** Today, as the example has it. */
export const TODAY = {
  weekday: "Wednesday",
  short: "Wed",
  date: 23,
  month: "December",
  monthShort: "Dec",
  year: 2026,
} as const

/** The time the example day opens at, in seconds from midnight. */
export const OPENS_AT = (10 * 60 + 24) * 60

/** The kinds of task, in the order every list shows them. */
export const CATEGORIES: ReadonlyArray<{
  readonly id: CategoryId
  readonly name: string
  readonly icon: Icon
}> = [
  { id: "deep", name: "Deep work", icon: IconPencil },
  { id: "meet", name: "Meetings", icon: IconUsers },
  { id: "admin", name: "Admin", icon: IconMail },
  { id: "health", name: "Health", icon: IconBarbell },
  { id: "home", name: "Home", icon: IconHome },
]

const byId = Object.fromEntries(CATEGORIES.map((category) => [category.id, category])) as Record<
  CategoryId,
  (typeof CATEGORIES)[number]
>

/** The name and the icon of a category. */
export const categoryOf = (id: CategoryId) => byId[id]

const at = (hour: number, minute = 0) => hour * 60 + minute

/** The tasks of today when a page opens. */
export const TASKS: ReadonlyArray<Task> = [
  {
    id: "swim",
    title: "Morning swim",
    category: "health",
    minutes: 45,
    start: at(7),
    focused: 45 * 60,
    done: true,
  },
  {
    id: "inbox",
    title: "Sort the inbox",
    category: "admin",
    minutes: 30,
    start: at(8, 30),
    focused: 28 * 60,
    done: true,
  },
  {
    id: "draft",
    title: "Draft the exhibition text",
    category: "deep",
    minutes: 90,
    start: at(9, 30),
    focused: 36 * 60,
    done: false,
  },
  {
    id: "priya",
    title: "Call with Priya",
    category: "meet",
    minutes: 30,
    start: at(11, 30),
    focused: 0,
    done: false,
  },
  {
    id: "plan",
    title: "Mark up the floor plan",
    category: "deep",
    minutes: 75,
    start: at(13, 30),
    focused: 0,
    done: false,
  },
  {
    id: "soup",
    title: "Cook lentil soup",
    category: "home",
    minutes: 45,
    start: at(18, 30),
    focused: 0,
    done: false,
  },
  {
    id: "grant",
    title: "Write the grant summary",
    category: "deep",
    minutes: 60,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "train",
    title: "Book the train to Porto",
    category: "admin",
    minutes: 15,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "jonas",
    title: "Catch up with Jonas",
    category: "meet",
    minutes: 30,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "run",
    title: "Stretch and a short run",
    category: "health",
    minutes: 30,
    start: null,
    focused: 0,
    done: false,
  },
  {
    id: "herbs",
    title: "Repot the balcony herbs",
    category: "home",
    minutes: 45,
    start: null,
    focused: 0,
    done: false,
  },
]

/** When today's focus so far happened. */
export const SESSIONS: ReadonlyArray<Session> = [
  { taskId: "swim", from: at(7) * 60, to: at(7, 45) * 60 },
  { taskId: "inbox", from: at(8, 31) * 60, to: at(8, 59) * 60 },
  { taskId: "draft", from: at(9, 34) * 60, to: at(10, 10) * 60 },
]

const past = (
  title: string,
  category: CategoryId,
  start: number,
  minutes: number,
  focused: number,
  done = true,
): PastTask => ({ title, category, start, minutes, focused, done })

/** The past week, Monday to Sunday. */
export const WEEK: ReadonlyArray<PastDay> = [
  {
    weekday: "Monday",
    short: "Mon",
    date: 14,
    tasks: [
      past("Morning swim", "health", at(7), 45, 45),
      past("Plan the week", "admin", at(8, 30), 30, 25),
      past("Outline the wall labels", "deep", at(9, 30), 120, 105),
      past("Curators' meeting", "meet", at(13), 60, 60),
      past("Answer lender emails", "admin", at(14, 30), 45, 20, false),
    ],
  },
  {
    weekday: "Tuesday",
    short: "Tue",
    date: 15,
    tasks: [
      past("Write the wall labels", "deep", at(9), 150, 140),
      past("Call the print shop", "admin", at(12), 15, 15),
      past("Lighting walk-through", "meet", at(14), 60, 55),
      past("Edit the audio guide", "deep", at(15, 30), 90, 75),
      past("Evening run", "health", at(18), 45, 40),
    ],
  },
  {
    weekday: "Wednesday",
    short: "Wed",
    date: 16,
    tasks: [
      past("Morning swim", "health", at(7), 45, 40),
      past("Budget review", "meet", at(10), 90, 85),
      past("Research the loan list", "deep", at(13), 120, 50, false),
      past("Expense report", "admin", at(16), 45, 0, false),
    ],
  },
  {
    weekday: "Thursday",
    short: "Thu",
    date: 17,
    tasks: [
      past("Finish the loan list", "deep", at(8, 30), 150, 150),
      past("Interview with Amina", "meet", at(11, 30), 45, 45),
      past("Sketch the entrance room", "deep", at(13, 30), 120, 115),
      past("Expense report", "admin", at(16), 45, 35),
      past("Yoga class", "health", at(18), 60, 60),
      past("Fix the kitchen shelf", "home", at(20), 30, 30),
    ],
  },
  {
    weekday: "Friday",
    short: "Fri",
    date: 18,
    tasks: [
      past("Proofread the labels", "deep", at(9), 90, 80),
      past("Team catch-up", "meet", at(11), 30, 30),
      past("Send the press images", "admin", at(13), 45, 40),
      past("Write the opening speech", "deep", at(14), 90, 35, false),
    ],
  },
  {
    weekday: "Saturday",
    short: "Sat",
    date: 19,
    tasks: [
      past("Long walk by the river", "health", at(9), 90, 90),
      past("Groceries and cooking", "home", at(16), 75, 60),
    ],
  },
  {
    weekday: "Sunday",
    short: "Sun",
    date: 20,
    tasks: [
      past("Clean the flat", "home", at(10), 60, 45),
      past("Call Mum", "home", at(17), 30, 30),
      past("Read the visitor study", "deep", at(19), 60, 0, false),
    ],
  },
]
