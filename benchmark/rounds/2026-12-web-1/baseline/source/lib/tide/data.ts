/**
 * The example content of Tide, shared by every vision. Everything lives in memory: a fresh page load
 * starts again from this data, and nothing is read from or written to a server.
 */
import type { Category, PastDay, Task } from "./types"

const h = (hours: number, minutes = 0) => hours * 60 + minutes

/** Labels and short codes of the categories, in display order. */
export const CATEGORIES: readonly { readonly id: Category; readonly label: string; readonly short: string }[] = [
  { id: "focus", label: "Deep work", short: "Deep" },
  { id: "meet", label: "Meetings", short: "Meet" },
  { id: "admin", label: "Admin", short: "Admin" },
  { id: "life", label: "Life", short: "Life" },
]

export function categoryLabel(category: Category): string {
  return CATEGORIES.find((entry) => entry.id === category)?.label ?? category
}

/** The durations offered when adding or editing a task, in minutes. */
export const DURATIONS: readonly number[] = [15, 30, 45, 60, 90, 120, 180]

/** The step that scheduling snaps to, in minutes. */
export const SNAP_MINUTES = 15

/** Today's tasks as a fresh page load shows them: some on the timeline, some waiting to be scheduled. */
export const SEED_TASKS: readonly Task[] = [
  {
    id: "t-pages",
    title: "Morning pages",
    note: "Three pages, longhand, before opening the laptop.",
    category: "life",
    duration: 30,
    start: h(8),
    done: true,
    focusedMs: 30 * 60_000,
  },
  {
    id: "t-standup",
    title: "Team standup",
    note: "Mention the roadmap draft and the release date.",
    category: "meet",
    duration: 15,
    start: h(9),
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-roadmap",
    title: "Draft the Q1 roadmap",
    note: "Three bets, one page each. Leave the numbers for Thursday.",
    category: "focus",
    duration: 90,
    start: h(9, 30),
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-lunch",
    title: "Lunch with Maya",
    note: "The noodle place on Harbour Street.",
    category: "life",
    duration: 60,
    start: h(12, 30),
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-review",
    title: "Design review: onboarding",
    note: "Bring the drop-off numbers from last week.",
    category: "meet",
    duration: 45,
    start: h(14),
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-invoices",
    title: "Inbox and invoices",
    note: "",
    category: "admin",
    duration: 30,
    start: h(15, 15),
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-run",
    title: "Run by the river",
    note: "Easy pace, 6 km.",
    category: "life",
    duration: 45,
    start: h(18),
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-release",
    title: "Write the release notes",
    note: "Version 2.4: offline mode and the new calendar sync.",
    category: "focus",
    duration: 45,
    start: null,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-jonas",
    title: "Reply to Jonas about the contract",
    note: "",
    category: "admin",
    duration: 15,
    start: null,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-refactor",
    title: "Refactor the date utilities",
    note: "Kill the three copies of startOfWeek.",
    category: "focus",
    duration: 60,
    start: null,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-oneonone",
    title: "Prepare the 1:1 agenda",
    note: "",
    category: "meet",
    duration: 30,
    start: null,
    done: false,
    focusedMs: 0,
  },
  {
    id: "t-dentist",
    title: "Book the dentist",
    note: "",
    category: "life",
    duration: 15,
    start: null,
    done: false,
    focusedMs: 0,
  },
]

/** Monday to Sunday of last week: made-up but plausible. */
export const PAST_WEEK: readonly PastDay[] = [
  {
    weekday: 0,
    plannedMinutes: 390,
    tasksPlanned: 8,
    tasksDone: 7,
    note: "Slow start, strong afternoon.",
    sessions: [
      { title: "Planning the week", category: "admin", start: h(8, 45), minutes: 30 },
      { title: "Pricing page copy", category: "focus", start: h(9, 30), minutes: 75 },
      { title: "Weekly sync", category: "meet", start: h(11), minutes: 45 },
      { title: "Pricing page copy", category: "focus", start: h(14), minutes: 90 },
      { title: "Expense report", category: "admin", start: h(16), minutes: 25 },
    ],
  },
  {
    weekday: 1,
    plannedMinutes: 420,
    tasksPlanned: 9,
    tasksDone: 8,
    note: "Best focus day in a month.",
    sessions: [
      { title: "Onboarding flow", category: "focus", start: h(8, 30), minutes: 110 },
      { title: "Standup", category: "meet", start: h(10, 30), minutes: 15 },
      { title: "Onboarding flow", category: "focus", start: h(11), minutes: 70 },
      { title: "Climbing", category: "life", start: h(13), minutes: 50 },
      { title: "Usability notes", category: "focus", start: h(14, 30), minutes: 95 },
      { title: "Inbox zero", category: "admin", start: h(16, 30), minutes: 30 },
    ],
  },
  {
    weekday: 2,
    plannedMinutes: 360,
    tasksPlanned: 8,
    tasksDone: 5,
    note: "Meetings ate the morning.",
    sessions: [
      { title: "Hiring panel", category: "meet", start: h(9), minutes: 60 },
      { title: "Roadmap review", category: "meet", start: h(10, 15), minutes: 75 },
      { title: "Analytics events", category: "focus", start: h(13, 30), minutes: 55 },
      { title: "Vendor call", category: "meet", start: h(15), minutes: 30 },
      { title: "Analytics events", category: "focus", start: h(16), minutes: 35 },
    ],
  },
  {
    weekday: 3,
    plannedMinutes: 400,
    tasksPlanned: 9,
    tasksDone: 7,
    note: "Shipped the onboarding beta.",
    sessions: [
      { title: "Release checklist", category: "admin", start: h(8, 30), minutes: 40 },
      { title: "Bug bash", category: "focus", start: h(9, 15), minutes: 120 },
      { title: "Standup", category: "meet", start: h(11, 30), minutes: 15 },
      { title: "Ship onboarding beta", category: "focus", start: h(13), minutes: 85 },
      { title: "Swim", category: "life", start: h(17, 30), minutes: 40 },
    ],
  },
  {
    weekday: 4,
    plannedMinutes: 330,
    tasksPlanned: 7,
    tasksDone: 6,
    note: "Short day, long lunch.",
    sessions: [
      { title: "Retro notes", category: "admin", start: h(9), minutes: 30 },
      { title: "Team retro", category: "meet", start: h(10), minutes: 60 },
      { title: "Docs for the API", category: "focus", start: h(11, 15), minutes: 65 },
      { title: "Docs for the API", category: "focus", start: h(14, 30), minutes: 50 },
    ],
  },
  {
    weekday: 5,
    plannedMinutes: 120,
    tasksPlanned: 4,
    tasksDone: 3,
    note: "Market, bike repair, a novel.",
    sessions: [
      { title: "Fix the bike", category: "life", start: h(10), minutes: 60 },
      { title: "Side project sketch", category: "focus", start: h(16), minutes: 45 },
    ],
  },
  {
    weekday: 6,
    plannedMinutes: 90,
    tasksPlanned: 3,
    tasksDone: 3,
    note: "Planned next week, then logged off.",
    sessions: [
      { title: "Long walk", category: "life", start: h(11), minutes: 70 },
      { title: "Plan next week", category: "admin", start: h(19), minutes: 25 },
    ],
  },
]

/** Totals of the week before last, for the review's comparisons. */
export const WEEK_BEFORE = {
  plannedMinutes: 2080,
  focusedMinutes: 1610,
  tasksPlanned: 46,
  tasksDone: 35,
} as const

export const WEEKDAY_SHORT: readonly string[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
export const WEEKDAY_LONG: readonly string[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
]
