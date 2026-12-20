/**
 * Tide's example content, shared by every vision. Everything lives in memory: no vision talks to a
 * server or the network. Times are minutes after midnight, durations are minutes, focused time is
 * milliseconds.
 */

/** What a task is about. There are exactly six kinds, so a vision can give each its own hue. */
export type TaskKind = "deep" | "admin" | "meeting" | "personal" | "errand" | "health"

export const TASK_KINDS: readonly TaskKind[] = [
  "deep",
  "admin",
  "meeting",
  "personal",
  "errand",
  "health",
]

/** A task for today. `start` is null while the task is unscheduled. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly kind: TaskKind
  /** The estimate, in minutes. */
  readonly minutes: number
  /** Minutes after midnight, or null when the task waits to be scheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Focus time already spent on the task, in milliseconds, not counting a running session. */
  readonly focusedMs: number
  /** A short free-text note, empty when there is none. */
  readonly note: string
}

/** The waking day most visions show: 07:00 to 23:00. The dial vision shows all 24 hours. */
export const DAY_START = 7 * 60
export const DAY_END = 23 * 60

const MINUTE = 60_000

function task(
  id: string,
  title: string,
  kind: TaskKind,
  minutes: number,
  start: number | null,
  options: { readonly done?: boolean; readonly focused?: number; readonly note?: string } = {},
): Task {
  return {
    id,
    title,
    kind,
    minutes,
    start,
    done: options.done ?? false,
    focusedMs: (options.focused ?? 0) * MINUTE,
    note: options.note ?? "",
  }
}

const at = (hours: number, minutes = 0) => hours * 60 + minutes

/** Today's example tasks: a few already on the timeline and a few waiting to be scheduled. */
export const EXAMPLE_TASKS: readonly Task[] = [
  task("t1", "Morning run along the river", "health", 45, at(7, 15), {
    done: true,
    focused: 45,
    note: "Easy pace, 6 km",
  }),
  task("t2", "Write the quarterly plan draft", "deep", 90, at(9), {
    focused: 35,
    note: "Start with the hiring section",
  }),
  task("t3", "Design review with Mara", "meeting", 30, at(11, 30)),
  task("t4", "Lunch with Sam", "personal", 60, at(12, 30)),
  task("t5", "Answer the supplier emails", "admin", 30, at(14)),
  task("t6", "Prototype the onboarding flow", "deep", 120, at(15)),
  task("t7", "Pick up the dry cleaning", "errand", 15, at(18, 15)),
  task("t8", "Read two chapters", "personal", 45, at(21, 30)),
  task("u1", "Renew the passport", "errand", 30, null, { note: "Photos are in the drawer" }),
  task("u2", "Plan the weekend hike", "personal", 30, null),
  task("u3", "Expense report for November", "admin", 45, null),
  task("u4", "Stretching and mobility", "health", 20, null),
  task("u5", "Sketch ideas for the talk", "deep", 60, null),
]

/** A task as it went on a past day. `actualStart` is null when the task never started. */
export interface PastTask {
  readonly title: string
  readonly kind: TaskKind
  /** The planned start, in minutes after midnight. */
  readonly start: number
  /** The planned length, in minutes. */
  readonly minutes: number
  /** When focus on it actually began, in minutes after midnight, or null if it never began. */
  readonly actualStart: number | null
  /** Minutes of focus actually spent on it. */
  readonly focused: number
  readonly done: boolean
}

/** One day of the past week. */
export interface PastDay {
  /** The full weekday name, such as "Monday". */
  readonly weekday: string
  /** The three-letter weekday, such as "Mon". */
  readonly short: string
  readonly tasks: readonly PastTask[]
  /** A one-line remark about the day, written as the planner would note it. */
  readonly remark: string
}

type Row = readonly [
  title: string,
  kind: TaskKind,
  start: number,
  minutes: number,
  actualStart: number | null,
  focused: number,
  done: boolean,
]

function day(weekday: string, remark: string, rows: readonly Row[]): PastDay {
  return {
    weekday,
    short: weekday.slice(0, 3),
    remark,
    tasks: rows.map(([title, kind, start, minutes, actualStart, focused, done]) => ({
      title,
      kind,
      start,
      minutes,
      actualStart,
      focused,
      done,
    })),
  }
}

/** The past week, Monday to Sunday: made up but plausible. */
export const PAST_WEEK: readonly PastDay[] = [
  day("Monday", "A strong start; the morning block held.", [
    ["Morning run", "health", at(7), 40, at(7), 40, true],
    ["Roadmap outline", "deep", at(9), 120, at(9, 5), 115, true],
    ["Team standup", "meeting", at(11, 30), 15, at(11, 30), 15, true],
    ["Invoice batch", "admin", at(14), 45, at(14, 20), 40, true],
    ["Customer interviews", "meeting", at(15, 30), 60, at(15, 30), 60, true],
    ["Groceries", "errand", at(18), 30, at(18, 10), 25, true],
  ]),
  day("Tuesday", "Meetings ran long and the afternoon slipped.", [
    ["Roadmap review", "meeting", at(9, 30), 60, at(9, 45), 75, true],
    ["Draft pricing memo", "deep", at(11), 90, at(11, 40), 50, false],
    ["Lunch with Ines", "personal", at(13), 60, at(13), 60, true],
    ["Hiring sync", "meeting", at(15), 30, at(15, 25), 30, true],
    ["Clear the inbox", "admin", at(16), 45, null, 0, false],
    ["Evening yoga", "health", at(19), 45, at(19), 45, true],
  ]),
  day("Wednesday", "Deep work day: few meetings, long focus.", [
    ["Morning run", "health", at(7), 40, at(7, 5), 35, true],
    ["Pricing memo", "deep", at(8, 30), 150, at(8, 30), 150, true],
    ["Prototype spike", "deep", at(13, 30), 120, at(13, 35), 110, true],
    ["Pharmacy", "errand", at(17, 30), 15, at(17, 30), 15, true],
    ["Read", "personal", at(21), 45, at(21, 10), 30, true],
  ]),
  day("Thursday", "Fragmented by interruptions; two tasks moved on.", [
    ["Standup", "meeting", at(9), 15, at(9), 15, true],
    ["Design critique", "meeting", at(10), 60, at(10), 60, true],
    ["Spec the import tool", "deep", at(11, 30), 90, at(12, 15), 40, false],
    ["Tax paperwork", "admin", at(14), 60, null, 0, false],
    ["One-to-one with Lee", "meeting", at(15, 30), 30, at(15, 40), 30, true],
    ["Bike repair", "errand", at(17), 30, at(17, 30), 30, true],
    ["Call parents", "personal", at(20), 30, at(20), 40, true],
  ]),
  day("Friday", "Shipped the prototype; a light, tidy afternoon.", [
    ["Morning run", "health", at(7), 40, at(7), 40, true],
    ["Finish the prototype", "deep", at(9), 120, at(9), 125, true],
    ["Demo to the team", "meeting", at(12), 30, at(12), 30, true],
    ["Weekly expenses", "admin", at(14), 30, at(14), 25, true],
    ["Plan next week", "admin", at(16), 30, at(16, 5), 30, true],
  ]),
  day("Saturday", "Slow by design: a long walk and a market run.", [
    ["Farmers market", "errand", at(9, 30), 60, at(10), 60, true],
    ["Hike in the hills", "health", at(11), 180, at(11, 15), 165, true],
    ["Sketchbook", "personal", at(17), 60, null, 0, false],
  ]),
  day("Sunday", "Rest, and a quiet hour of reading at night.", [
    ["Brunch with friends", "personal", at(11), 90, at(11, 20), 90, true],
    ["Meal prep", "errand", at(16), 60, at(16), 50, true],
    ["Review the week", "admin", at(18), 30, at(18, 30), 20, true],
    ["Read", "personal", at(21), 60, at(21), 60, true],
  ]),
]
