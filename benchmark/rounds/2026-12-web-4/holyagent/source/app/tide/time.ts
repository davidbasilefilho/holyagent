import type { PastDay, PastTask, Task } from "./data"

/** "9:05" style clock time for minutes after midnight (24-hour). */
export function formatClock(minutes: number): string {
  const whole = Math.round(minutes)
  const wrapped = ((whole % 1440) + 1440) % 1440
  const hours = Math.floor(wrapped / 60)
  const rest = wrapped % 60
  return `${hours}:${String(rest).padStart(2, "0")}`
}

/** "09:05" style clock time, always five characters, for fixed-width columns. */
export function formatClockPadded(minutes: number): string {
  return formatClock(minutes).padStart(5, "0")
}

/** "1 h 30 min", "45 min" or "2 h" for a length in minutes. */
export function formatDuration(minutes: number): string {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (hours === 0) return `${rest} min`
  if (rest === 0) return `${hours} h`
  return `${hours} h ${rest} min`
}

/** "12:34" style minutes and seconds for a countdown in milliseconds; hours shown when needed. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const mm = String(minutes).padStart(hours > 0 ? 2 : 1, "0")
  const ss = String(seconds).padStart(2, "0")
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}

/** A spoken-style length for screen readers: "1 hour 5 minutes". */
export function speakDuration(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`)
  if (rest > 0 || hours === 0) parts.push(`${rest} ${rest === 1 ? "minute" : "minutes"}`)
  return parts.join(" ")
}

const SMALL = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
]
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]

/** A whole number from 0 to 999 in words, such as "forty-five"; larger numbers stay as digits. */
export function numberWords(value: number): string {
  const n = Math.round(value)
  if (n < 0 || n > 999) return String(n)
  if (n < 20) return SMALL[n] ?? String(n)
  if (n < 100) {
    const tens = TENS[Math.floor(n / 10)] ?? ""
    const ones = n % 10
    return ones === 0 ? tens : `${tens}-${SMALL[ones] ?? ""}`
  }
  const hundreds = `${SMALL[Math.floor(n / 100)] ?? ""} hundred`
  const rest = n % 100
  return rest === 0 ? hundreds : `${hundreds} and ${numberWords(rest)}`
}

/** Rounds to the nearest step, 15 minutes by default. */
export function snap(minutes: number, step = 15): number {
  return Math.round(minutes / step) * step
}

/** Whether two spans of minutes overlap. */
export function overlaps(aStart: number, aMinutes: number, bStart: number, bMinutes: number) {
  return aStart < bStart + bMinutes && bStart < aStart + aMinutes
}

/**
 * The first start at or after `from`, on a `step` grid and before `dayEnd`, where a task of
 * `minutes` fits without overlapping another scheduled task. Falls back to `from` snapped when the
 * day is full. Useful for keyboard scheduling ("place in the next free slot").
 */
export function findFreeSlot(
  tasks: readonly Task[],
  minutes: number,
  from: number,
  dayEnd: number,
  ignoreId?: string,
  step = 15,
): number {
  const others = tasks.filter((task) => task.start !== null && task.id !== ignoreId)
  const first = Math.ceil(from / step) * step
  for (let start = first; start + minutes <= dayEnd; start += step) {
    const clash = others.some((task) => overlaps(start, minutes, task.start ?? 0, task.minutes))
    if (!clash) return start
  }
  return first
}

/** How a past task went, in the terms of a departures board. */
export type PastStatus = "on time" | "delayed" | "cancelled"

/** Started within five minutes of plan: on time; later: delayed; never started: cancelled. */
export function pastStatus(task: PastTask): PastStatus {
  if (task.actualStart === null) return "cancelled"
  return task.actualStart - task.start > 5 ? "delayed" : "on time"
}

/** The totals of one past day. */
export interface DaySummary {
  readonly plannedMinutes: number
  readonly focusedMinutes: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  /** Focused over planned, from 0 up (can pass 1 when tasks ran long). */
  readonly ratio: number
  readonly onTime: number
  readonly delayed: number
  readonly cancelled: number
}

export function summarizeDay(day: PastDay): DaySummary {
  const plannedMinutes = day.tasks.reduce((sum, task) => sum + task.minutes, 0)
  const focusedMinutes = day.tasks.reduce((sum, task) => sum + task.focused, 0)
  const statuses = day.tasks.map(pastStatus)
  return {
    plannedMinutes,
    focusedMinutes,
    tasksPlanned: day.tasks.length,
    tasksDone: day.tasks.filter((task) => task.done).length,
    ratio: plannedMinutes === 0 ? 0 : focusedMinutes / plannedMinutes,
    onTime: statuses.filter((status) => status === "on time").length,
    delayed: statuses.filter((status) => status === "delayed").length,
    cancelled: statuses.filter((status) => status === "cancelled").length,
  }
}

/** The totals of the whole week, with its best and weakest day by focused share of plan. */
export interface WeekSummary extends DaySummary {
  readonly days: readonly DaySummary[]
  readonly bestDay: number
  readonly weakestDay: number
}

export function summarizeWeek(week: readonly PastDay[]): WeekSummary {
  const days = week.map(summarizeDay)
  const sum = (pick: (day: DaySummary) => number) => days.reduce((total, d) => total + pick(d), 0)
  const plannedMinutes = sum((d) => d.plannedMinutes)
  const focusedMinutes = sum((d) => d.focusedMinutes)
  let bestDay = 0
  let weakestDay = 0
  days.forEach((d, index) => {
    if (d.ratio > (days[bestDay]?.ratio ?? 0)) bestDay = index
    if (d.ratio < (days[weakestDay]?.ratio ?? Infinity)) weakestDay = index
  })
  return {
    days,
    plannedMinutes,
    focusedMinutes,
    tasksPlanned: sum((d) => d.tasksPlanned),
    tasksDone: sum((d) => d.tasksDone),
    ratio: plannedMinutes === 0 ? 0 : focusedMinutes / plannedMinutes,
    onTime: sum((d) => d.onTime),
    delayed: sum((d) => d.delayed),
    cancelled: sum((d) => d.cancelled),
    bestDay,
    weakestDay,
  }
}
