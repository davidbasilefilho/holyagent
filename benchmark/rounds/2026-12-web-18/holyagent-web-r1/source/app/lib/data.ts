import { type CategoryId, STEP, type Task } from "./model"

/**
 * Today's example tasks. They sit around the present moment, between two limits that keep them all
 * inside the day, so the timeline has something before, at and after now whenever it is opened.
 */
export const exampleTasks = (now: number): ReadonlyArray<Task> => {
  const anchor = Math.min(17 * 60, Math.max(10 * 60, Math.floor(now / STEP) * STEP))
  return [
    {
      id: "inbox",
      title: "Clear the inbox",
      category: "admin",
      minutes: 30,
      start: anchor - 165,
      done: true,
      focused: 27 * 60,
    },
    {
      id: "sketch",
      title: "Sketch the onboarding flow",
      category: "deep",
      minutes: 60,
      start: anchor - 120,
      done: true,
      focused: 56 * 60,
    },
    {
      id: "call",
      title: "Call with Maja",
      category: "people",
      minutes: 30,
      start: anchor - 45,
      done: true,
      focused: 30 * 60,
    },
    {
      id: "brief",
      title: "Write the launch brief",
      category: "deep",
      minutes: 90,
      start: anchor - 15,
      done: false,
      focused: 12 * 60,
    },
    {
      id: "review",
      title: "Review pull requests",
      category: "admin",
      minutes: 45,
      start: anchor + 105,
      done: false,
      focused: 0,
    },
    {
      id: "run",
      title: "Run by the river",
      category: "health",
      minutes: 45,
      start: anchor + 195,
      done: false,
      focused: 0,
    },
    {
      id: "plants",
      title: "Water the plants",
      category: "home",
      minutes: 15,
      start: anchor + 255,
      done: false,
      focused: 0,
    },
    waiting("talk", "Outline the April talk", "deep", 60),
    waiting("lease", "Reply to Priya about the lease", "people", 15),
    waiting("dentist", "Book the dentist", "health", 15),
    waiting("shelves", "Tidy the study shelves", "home", 45),
    waiting("budget", "Update the travel budget", "admin", 30),
    waiting("light", "Fix the rear bike light", "home", 30),
  ]
}

const waiting = (id: string, title: string, category: CategoryId, minutes: number): Task => ({
  id,
  title,
  category,
  minutes,
  start: null,
  done: false,
  focused: 0,
})

/** A task of a past day: focused is in minutes there. */
export interface PastTask {
  readonly title: string
  readonly category: CategoryId
  readonly start: number
  readonly minutes: number
  readonly focused: number
  readonly done: boolean
}

type PastRow = readonly [
  title: string,
  category: CategoryId,
  hour: number,
  minutes: number,
  focused: number,
  done: boolean,
]

/** Made-up past days, by weekday from Sunday, so weekends stay light whatever today is. */
const PAST: ReadonlyArray<ReadonlyArray<PastRow>> = [
  [
    ["Long run on the coast path", "health", 9, 75, 75, true],
    ["Plan the week", "admin", 11, 30, 25, true],
    ["Cook for the week", "home", 16, 90, 70, true],
  ],
  [
    ["Plan the sprint", "people", 9, 45, 45, true],
    ["Draft the pricing page", "deep", 10, 120, 95, true],
    ["Expense report", "admin", 13.5, 30, 30, true],
    ["Prototype the search", "deep", 14.5, 90, 40, false],
    ["Swim", "health", 18, 45, 45, true],
  ],
  [
    ["Prototype the search", "deep", 8.5, 150, 140, true],
    ["Coffee with Tomas", "people", 11.5, 45, 45, true],
    ["Answer support notes", "admin", 13, 45, 40, true],
    ["Test the search with Ana", "people", 15, 60, 55, true],
    ["Stretch", "health", 18.5, 15, 15, true],
    ["Fix the kitchen tap", "home", 19.5, 45, 30, true],
  ],
  [
    ["Read the usability notes", "deep", 9, 60, 35, true],
    ["Team review", "people", 10.5, 60, 60, true],
    ["Rewrite the empty states", "deep", 13, 120, 45, false],
    ["Renew the insurance", "admin", 16, 30, 0, false],
    ["Climbing", "health", 18, 90, 90, true],
  ],
  [
    ["Rewrite the empty states", "deep", 9, 120, 115, true],
    ["Renew the insurance", "admin", 11.5, 30, 25, true],
    ["Lunch with Ines", "people", 12.5, 60, 60, true],
    ["Icon pass", "deep", 14, 90, 85, true],
    ["Laundry", "home", 17, 30, 20, true],
  ],
  [
    ["Ship the search", "deep", 9, 90, 90, true],
    ["Write the release note", "deep", 11, 45, 40, true],
    ["Review with Maja", "people", 13, 45, 30, true],
    ["File the invoices", "admin", 14.5, 45, 15, false],
    ["Swim", "health", 17.5, 45, 0, false],
  ],
  [
    ["Farmers market", "home", 9.5, 60, 60, true],
    ["Call home", "people", 12, 30, 30, true],
    ["Repaint the balcony door", "home", 14, 120, 80, false],
  ],
]

export const pastTasks = (weekday: number): ReadonlyArray<PastTask> =>
  (PAST[weekday] ?? []).map(([title, category, hour, minutes, focused, done]) => ({
    title,
    category,
    start: hour * 60,
    minutes,
    focused,
    done,
  }))
