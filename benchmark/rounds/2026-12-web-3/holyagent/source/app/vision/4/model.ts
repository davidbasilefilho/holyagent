/**
 * Punch's pure helpers: the slot geometry of the card, how a task fills its cells, the typed
 * commands and the hour-by-hour shape of a past day. Shared data and state stay in app/tide.
 */

import {
  CATEGORIES,
  DAY_END,
  DAY_START,
  SLOT_MINUTES,
  formatClock,
  type Category,
  type ReviewDay,
  type Task,
} from "../../tide/data"

/** Hour rows on the card, and 15-minute cells in each. */
export const ROWS = (DAY_END - DAY_START) / 60
export const PER_ROW = 60 / SLOT_MINUTES
/** A cell fills in this many steps, so the punch advances like a machine, not like a bar. */
export const FILL_STEPS = 6

export function cellCount(minutes: number): number {
  return Math.max(1, Math.ceil(minutes / SLOT_MINUTES))
}

/** One run of cells inside a single hour row. */
export interface Segment {
  /** Hour row, 0 for the first hour of the day. */
  readonly row: number
  /** First column in the row, 0 to 3. */
  readonly col: number
  readonly cells: number
  /** Index of the first cell of this run within the whole task. */
  readonly first: number
}

/** Splits a task into the runs of cells it occupies, one run per hour row. */
export function segmentsFor(start: number, minutes: number): Segment[] {
  const out: Segment[] = []
  let remaining = cellCount(minutes)
  let slot = Math.round((start - DAY_START) / SLOT_MINUTES)
  let first = 0
  while (remaining > 0) {
    const row = Math.floor(slot / PER_ROW)
    const col = slot % PER_ROW
    const cells = Math.min(remaining, PER_ROW - col)
    out.push({ row, col, cells, first })
    slot += cells
    first += cells
    remaining -= cells
  }
  return out
}

/** The run that carries the title: the first one, unless it is a single cell and a wider one follows. */
export function titleSegment(segments: readonly Segment[]): number {
  const firstRun = segments[0]
  if (!firstRun || segments.length === 1 || firstRun.cells > 1) return 0
  let best = 0
  segments.forEach((segment, index) => {
    if (segment.cells > (segments[best]?.cells ?? 0)) best = index
  })
  return best
}

/** "9 AM" or "12 PM" for the first minute of an hour row. */
export function hourLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60) % 24
  return `${hours % 12 === 0 ? 12 : hours % 12} ${hours < 12 ? "AM" : "PM"}`
}

/** "9:30 to 11:00 AM", with the period said once when both ends share it. */
export function compactRange(start: number, minutes: number): string {
  const from = formatClock(start).split(" ")
  const to = formatClock(start + minutes).split(" ")
  return from[1] === to[1]
    ? `${from[0]}–${to[0]} ${to[1]}`
    : `${from[0]} ${from[1]}–${to[0]} ${to[1]}`
}

/** The scheduled task that covers the cell starting at `minute`, if any. */
export function taskAt(tasks: readonly Task[], minute: number): Task | null {
  return (
    tasks.find(
      (task) => task.start !== null && task.start <= minute && minute < task.start + task.minutes,
    ) ?? null
  )
}

/** How much of cell `index` is punched, from 0 to 1, in whole steps. */
export function cellFill(focusedMinutes: number, index: number): number {
  const raw = focusedMinutes / SLOT_MINUTES - index
  if (raw >= 1) return 1
  if (raw <= 0) return 0
  return Math.floor(raw * FILL_STEPS) / FILL_STEPS
}

/** "4h 55m", "6h" or "45m": a short length for tables. */
export function shortDuration(minutes: number): string {
  const rounded = Math.round(Math.abs(minutes))
  const hours = Math.floor(rounded / 60)
  const mins = rounded % 60
  if (hours === 0) return `${mins}m`
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`
}

/** "+87 min" or "−58 min" with a real minus sign. */
export function signedMinutes(minutes: number): string {
  const rounded = Math.round(minutes)
  if (rounded === 0) return "0 min"
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)} min`
}

/* ---------------------------------------------------------------- commands */

export type View = "today" | "week"

export type Command =
  | {
      readonly kind: "add"
      readonly title: string
      readonly minutes: number
      readonly category: Category
      readonly at: number | null
    }
  | { readonly kind: "start" | "done" | "remove" | "edit" | "unschedule"; readonly query: string }
  | { readonly kind: "schedule"; readonly query: string; readonly at: number | null }
  | { readonly kind: "pause" | "resume" | "stop" }
  | { readonly kind: "view"; readonly view: View }
  | { readonly kind: "error"; readonly message: string }

/** Every typed command, for the visible list and the active-row highlight. */
export const COMMAND_LIST: readonly {
  readonly verb: string
  readonly example: string
  readonly gloss: string
}[] = [
  {
    verb: "add",
    example: "add Call Sam 30m admin",
    gloss: "Add to the queue; end with at 3pm to place it",
  },
  { verb: "start", example: "start invoices", gloss: "Start the timer on a task" },
  { verb: "pause", example: "pause", gloss: "Hold the timer" },
  { verb: "resume", example: "resume", gloss: "Carry on after a pause" },
  { verb: "stop", example: "stop", gloss: "End the focus session" },
  { verb: "done", example: "done invoices", gloss: "Mark a task done" },
  { verb: "schedule", example: "schedule inbox at 4pm", gloss: "Place a task on the card" },
  { verb: "unschedule", example: "unschedule inbox", gloss: "Send a task back to the queue" },
  { verb: "edit", example: "edit onboarding", gloss: "Change title, length or category" },
  { verb: "remove", example: "remove dentist", gloss: "Delete a task, after asking" },
  { verb: "week", example: "week", gloss: "Open the weekly review (today returns)" },
]

const VERBS: Readonly<Record<string, string>> = {
  add: "add",
  new: "add",
  start: "start",
  begin: "start",
  focus: "start",
  pause: "pause",
  hold: "pause",
  resume: "resume",
  continue: "resume",
  stop: "stop",
  end: "stop",
  done: "done",
  finish: "done",
  complete: "done",
  remove: "remove",
  delete: "remove",
  edit: "edit",
  schedule: "schedule",
  place: "schedule",
  unschedule: "unschedule",
  queue: "unschedule",
  week: "week",
  review: "week",
  today: "today",
}

/** "3pm", "15:30", "9:30am" or a bare hour to minutes after midnight; `null` when it is not a time. */
export function parseClock(token: string): number | null {
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(token.trim())
  if (!match) return null
  let hours = Number(match[1])
  const mins = Number(match[2] ?? 0)
  const period = match[3]?.toLowerCase()
  if (mins > 59 || hours > 24) return null
  if (period === "pm" && hours < 12) hours += 12
  else if (period === "am" && hours === 12) hours = 0
  else if (!period && hours < DAY_START / 60) hours += 12
  const total = hours * 60 + mins
  return total >= DAY_START && total < DAY_END
    ? Math.round(total / SLOT_MINUTES) * SLOT_MINUTES
    : null
}

/** "30m", "45min", "2h", "1.5h" or "1h30" to minutes, in whole cells; `null` when it is not a length. */
export function parseLength(token: string): number | null {
  const compound = /^(\d+)h(\d{1,2})m?$/i.exec(token)
  const simple = /^(\d+(?:\.\d+)?)(m|min|mins|h|hr|hrs)$/i.exec(token)
  let minutes: number
  if (compound) minutes = Number(compound[1]) * 60 + Number(compound[2])
  else if (simple) minutes = Number(simple[1]) * (simple[2]!.toLowerCase().startsWith("h") ? 60 : 1)
  else return null
  return Math.min(240, Math.max(SLOT_MINUTES, Math.ceil(minutes / SLOT_MINUTES) * SLOT_MINUTES))
}

function parseCategory(token: string): Category | null {
  const lower = token.toLowerCase()
  const match = CATEGORIES.find(
    (category) => category.id === lower || category.label.toLowerCase().split(" ")[0] === lower,
  )
  return match?.id ?? null
}

/** Turns what was typed into a command, or an error that says how to fix it; `null` when empty. */
export function parseCommand(text: string): Command | null {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return null
  const verb = VERBS[words[0]!.toLowerCase()]
  const rest = words.slice(1)
  switch (verb) {
    case "add": {
      let minutes: number | null = null
      let category: Category | null = null
      let at: number | null = null
      for (;;) {
        const last = rest.at(-1)
        if (last === undefined) break
        const before = rest.at(-2)?.toLowerCase()
        const time = before === "at" ? parseClock(last) : null
        if (time !== null) {
          at = time
          rest.length -= 2
        } else if (before === "at" && /^\d/.test(last)) {
          return {
            kind: "error",
            message: `"${last}" is outside the card; try a time from 6am to 10:45pm.`,
          }
        } else if (category === null && parseCategory(last)) {
          category = parseCategory(last)
          rest.pop()
        } else if (minutes === null && parseLength(last) !== null) {
          minutes = parseLength(last)
          rest.pop()
        } else break
      }
      const title = rest.join(" ")
      if (!title) return { kind: "error", message: "Add what? Try: add Call Sam 30m admin" }
      return { kind: "add", title, minutes: minutes ?? 30, category: category ?? "admin", at }
    }
    case "start":
    case "done":
    case "remove":
    case "edit":
    case "unschedule":
      return { kind: verb, query: rest.join(" ") }
    case "schedule": {
      const marker = rest.findLastIndex((word) => word.toLowerCase() === "at")
      if (marker === -1) return { kind: "schedule", query: rest.join(" "), at: null }
      const time = parseClock(rest.slice(marker + 1).join(""))
      if (time === null) {
        return {
          kind: "error",
          message: "Use a time from 6am to 10:45pm, such as: schedule inbox at 4pm",
        }
      }
      return { kind: "schedule", query: rest.slice(0, marker).join(" "), at: time }
    }
    case "pause":
    case "resume":
    case "stop":
      return { kind: verb }
    case "week":
      return { kind: "view", view: "week" }
    case "today":
      return { kind: "view", view: "today" }
    default:
      return {
        kind: "error",
        message: `"${words[0]}" is not a command. Try add, start, pause, resume, stop, done or week.`,
      }
  }
}

/** The task a typed query points at: whole title, then every word as a word start, then as any part. */
export function findTask(tasks: readonly Task[], query: string): Task | null {
  const needle = query.trim().toLowerCase()
  if (!needle) return null
  const words = needle.split(/\s+/)
  const open = (list: Task[]) => list.find((task) => !task.done) ?? list[0] ?? null
  const exact = tasks.filter((task) => task.title.toLowerCase() === needle)
  if (exact.length > 0) return open(exact)
  const byWord = tasks.filter((task) => {
    const titleWords = task.title.toLowerCase().split(/\s+/)
    return words.every((word) => titleWords.some((titleWord) => titleWord.startsWith(word)))
  })
  if (byWord.length > 0) return open(byWord)
  return open(
    tasks.filter((task) => words.every((word) => task.title.toLowerCase().includes(word))),
  )
}

/* ------------------------------------------------------------------ review */

/** Hours shown on the weekly heatmap, one row each: 6 AM to 10 PM. */
export const HEAT_HOURS = ROWS

function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A working day's typical weight for each hour from 6 AM: a morning peak, a lunch dip, a second wave. */
const HOUR_WEIGHT = [
  0.1, 0.3, 0.8, 1.5, 1.8, 1.5, 0.5, 0.7, 1.4, 1.6, 1.2, 0.7, 0.3, 0.2, 0.15, 0.05, 0.02,
]

/**
 * The past days are stored as totals, so the heatmap spreads each day's focused minutes over the
 * hours: always the same spread for the same day, never more than 60 minutes in an hour, and the
 * hours add up to the day's total.
 */
export function hourlyFocus(day: ReviewDay): number[] {
  const random = seeded(day.date * 7919)
  const weekend = day.weekday === "Sat" || day.weekday === "Sun"
  const weights = HOUR_WEIGHT.map((weight) => {
    const base = weekend ? Math.sqrt(weight) : weight
    return base * (0.55 + random() * 0.9)
  })
  const hours = Array.from({ length: HEAT_HOURS }, () => 0)
  let remaining = day.focusedMinutes
  for (let pass = 0; pass < 6 && remaining >= 5; pass += 1) {
    const open = hours.flatMap((minutes, hour) => (minutes < 60 ? [hour] : []))
    const total = open.reduce((sum, hour) => sum + (weights[hour] ?? 0), 0)
    if (open.length === 0 || total === 0) break
    let given = 0
    for (const hour of open) {
      const share = Math.floor((remaining * (weights[hour] ?? 0)) / total / 5) * 5
      const add = Math.min(60 - (hours[hour] ?? 0), share)
      hours[hour] = (hours[hour] ?? 0) + add
      given += add
    }
    if (given === 0) break
    remaining -= given
  }
  const order = hours
    .map((_, hour) => hour)
    .toSorted((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0))
  while (remaining >= 5) {
    const hour = order.find((candidate) => (hours[candidate] ?? 0) < 60)
    if (hour === undefined) break
    const add = Math.min(60 - (hours[hour] ?? 0), remaining)
    hours[hour] = (hours[hour] ?? 0) + add
    remaining -= add
  }
  return hours
}

/** Darkness step for a heatmap cell: 0 for none, then 1 to 4 for each quarter hour. */
export function heatLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0
  if (minutes <= 15) return 1
  if (minutes <= 30) return 2
  if (minutes <= 45) return 3
  return 4
}
