import type { CategoryId, PastDay, PastTask, Session, Task } from "./model"

// The example content of every vision: one Thursday, and the week before it. The day's clock
// starts at a fixed time, so a page looks the same whenever it is opened, and runs from there.

const at = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number)
  return hours * 60 + minutes
}

export const TODAY = {
  weekday: "Thursday",
  short: "Thu",
  day: 14,
  month: "May",
  shortMonth: "May",
  year: 2026,
} as const

/** What the clock says when a page opens, in seconds after midnight. */
export const OPENING_TIME = at("10:24") * 60

/** The task that is under way when a page opens. */
export const OPENING_TASK = "report"

const task = (
  id: string,
  title: string,
  category: CategoryId,
  minutes: number,
  start: string | null,
  done = false,
): Task => ({ id, title, category, minutes, start: start === null ? null : at(start), done })

export const TASKS: ReadonlyArray<Task> = [
  task("run", "Morning run", "health", 45, "07:00", true),
  task("landlord", "Reply to the landlord", "home", 15, "08:30", true),
  task("standup", "Team standup", "meetings", 30, "09:00", true),
  task("report", "Draft the spring report", "work", 90, "09:45"),
  task("review", "Design review with Ana", "meetings", 45, "11:30"),
  task("walk", "Walk with Sam", "health", 30, "13:00"),
  task("interviews", "Sort the interview notes", "work", 60, "14:00"),
  task("spanish", "Spanish lesson", "learning", 45, "16:30"),
  task("dinner", "Cook dinner for four", "home", 60, "19:00"),
  task("dentist", "Book the dentist", "health", 15, null),
  task("chapter", "Read chapter six", "learning", 45, null),
  task("talk", "Outline the conference talk", "work", 60, null),
  task("tap", "Fix the dripping tap", "home", 30, null),
  task("call", "Call Priya about the budget", "meetings", 30, null),
]

/** Seconds focused on each task before the page opens. */
export const FOCUS: Readonly<Record<string, number>> = {
  run: 45 * 60,
  landlord: 12 * 60,
  standup: 30 * 60,
  report: 32 * 60,
}

export const SESSIONS: ReadonlyArray<Session> = [
  { taskId: "run", from: at("07:00") * 60, to: at("07:45") * 60 },
  { taskId: "landlord", from: at("08:30") * 60, to: at("08:42") * 60 },
  { taskId: "standup", from: at("09:00") * 60, to: at("09:30") * 60 },
  { taskId: "report", from: at("09:46") * 60, to: at("10:18") * 60 },
]

const past = (
  title: string,
  category: CategoryId,
  start: string,
  minutes: number,
  focused = minutes,
  done = true,
): PastTask => ({ title, category, start: at(start), minutes, focused, done })

/** Last week, Monday to Sunday. */
export const WEEK: ReadonlyArray<PastDay> = [
  {
    name: "Monday",
    short: "Mon",
    date: 4,
    tasks: [
      past("Plan the week", "work", "08:30", 30, 25),
      past("Team standup", "meetings", "09:00", 30),
      past("Budget figures", "work", "10:00", 90, 80),
      past("Swim", "health", "12:30", 45, 40),
      past("Write the project brief", "work", "14:00", 120, 75, false),
      past("Laundry", "home", "18:30", 30, 20),
    ],
  },
  {
    name: "Tuesday",
    short: "Tue",
    date: 5,
    tasks: [
      past("Morning run", "health", "07:00", 45),
      past("Team standup", "meetings", "09:00", 30),
      past("Finish the project brief", "work", "09:45", 120, 115),
      past("Call with the printer", "meetings", "13:30", 30, 25),
      past("Sketch the poster", "work", "14:15", 90),
      past("Spanish lesson", "learning", "16:30", 45),
      past("Read chapter four", "learning", "20:30", 45, 35),
    ],
  },
  {
    name: "Wednesday",
    short: "Wed",
    date: 6,
    tasks: [
      past("Team standup", "meetings", "09:00", 30),
      past("Interview with Leila", "meetings", "10:00", 60, 55),
      past("Interview with Tom", "meetings", "11:30", 60, 60),
      past("Answer mail", "work", "14:00", 45, 30, false),
      past("Outline the report", "work", "15:00", 90, 40, false),
      past("Water the plants", "home", "18:00", 15, 10),
    ],
  },
  {
    name: "Thursday",
    short: "Thu",
    date: 7,
    tasks: [
      past("Morning run", "health", "07:00", 45, 40),
      past("Team standup", "meetings", "09:00", 30),
      past("Collect report sources", "work", "09:45", 120, 105),
      past("Poster corrections", "work", "13:00", 60, 55),
      past("Spanish lesson", "learning", "16:30", 45),
      past("Fix the bike", "home", "18:00", 60, 30, false),
    ],
  },
  {
    name: "Friday",
    short: "Fri",
    date: 8,
    tasks: [
      past("Team standup", "meetings", "09:00", 30, 25),
      past("Review the week", "work", "10:00", 45, 35),
      past("Send the invoices", "work", "11:00", 30, 30),
      past("Lunch with Noor", "meetings", "12:30", 60, 60),
      past("Read chapter five", "learning", "15:00", 45, 15, false),
    ],
  },
  {
    name: "Saturday",
    short: "Sat",
    date: 9,
    tasks: [
      past("Market and groceries", "home", "09:30", 60, 55),
      past("Long run", "health", "11:00", 75, 75),
      past("Clean the kitchen", "home", "16:00", 45, 30),
    ],
  },
  {
    name: "Sunday",
    short: "Sun",
    date: 10,
    tasks: [
      past("Yoga", "health", "10:00", 45, 40),
      past("Read chapter five", "learning", "15:00", 60, 50),
    ],
  },
]

export const WEEK_LABEL = "4 to 10 May"
