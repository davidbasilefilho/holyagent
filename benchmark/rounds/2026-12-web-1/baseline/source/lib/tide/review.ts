import { CATEGORIES, PAST_WEEK, WEEK_BEFORE, WEEKDAY_LONG, WEEKDAY_SHORT } from "./data"
import type { Category, PastDay, PastSession } from "./types"

/** A day of last week with its figures worked out. */
export interface DaySummary {
  readonly weekday: number
  readonly short: string
  readonly long: string
  readonly plannedMinutes: number
  readonly focusedMinutes: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  /** Focused over planned, from 0 (can exceed 1). */
  readonly followThrough: number
  readonly longestSession: number
  readonly byCategory: Readonly<Record<Category, number>>
  readonly sessions: readonly PastSession[]
  readonly note: string
}

export interface WeekSummary {
  readonly days: readonly DaySummary[]
  readonly plannedMinutes: number
  readonly focusedMinutes: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  readonly sessionCount: number
  readonly longestSession: { readonly minutes: number; readonly title: string; readonly weekday: number }
  readonly byCategory: Readonly<Record<Category, number>>
  /** The weekday with the most focus. */
  readonly bestDay: DaySummary
  /** Focus minutes by hour of day over the week, index = hour 0–23. */
  readonly byHour: readonly number[]
  /** The hour of day with the most focus. */
  readonly peakHour: number
  /** Changes against the week before, as differences. */
  readonly delta: {
    readonly plannedMinutes: number
    readonly focusedMinutes: number
    readonly tasksDone: number
    /** Change in follow-through, in percentage points. */
    readonly followThroughPoints: number
  }
  readonly followThrough: number
}

function emptyCategories(): Record<Category, number> {
  return { focus: 0, meet: 0, admin: 0, life: 0 }
}

/** Focus minutes of a session that fall inside each hour of the day. */
function addToHours(byHour: number[], session: PastSession) {
  let cursor = session.start
  const end = session.start + session.minutes
  while (cursor < end) {
    const hour = Math.floor(cursor / 60)
    const next = Math.min(end, (hour + 1) * 60)
    byHour[hour] = (byHour[hour] ?? 0) + (next - cursor)
    cursor = next
  }
}

function summarizeDay(day: PastDay): DaySummary {
  const byCategory = emptyCategories()
  let focusedMinutes = 0
  let longestSession = 0
  for (const session of day.sessions) {
    byCategory[session.category] += session.minutes
    focusedMinutes += session.minutes
    longestSession = Math.max(longestSession, session.minutes)
  }
  return {
    weekday: day.weekday,
    short: WEEKDAY_SHORT[day.weekday] ?? "",
    long: WEEKDAY_LONG[day.weekday] ?? "",
    plannedMinutes: day.plannedMinutes,
    focusedMinutes,
    tasksPlanned: day.tasksPlanned,
    tasksDone: day.tasksDone,
    followThrough: day.plannedMinutes > 0 ? focusedMinutes / day.plannedMinutes : 0,
    longestSession,
    byCategory,
    sessions: day.sessions,
    note: day.note,
  }
}

/** Last week, summarized for the review. */
export function summarizeWeek(week: readonly PastDay[] = PAST_WEEK): WeekSummary {
  const days = week.map(summarizeDay)
  const byCategory = emptyCategories()
  const byHour: number[] = Array.from({ length: 24 }, () => 0)
  let longestSession = { minutes: 0, title: "", weekday: 0 }
  let sessionCount = 0
  for (const day of week) {
    for (const session of day.sessions) {
      byCategory[session.category] += session.minutes
      addToHours(byHour, session)
      sessionCount += 1
      if (session.minutes > longestSession.minutes) {
        longestSession = { minutes: session.minutes, title: session.title, weekday: day.weekday }
      }
    }
  }
  const plannedMinutes = days.reduce((sum, day) => sum + day.plannedMinutes, 0)
  const focusedMinutes = days.reduce((sum, day) => sum + day.focusedMinutes, 0)
  const tasksPlanned = days.reduce((sum, day) => sum + day.tasksPlanned, 0)
  const tasksDone = days.reduce((sum, day) => sum + day.tasksDone, 0)
  const bestDay = days.reduce((best, day) => (day.focusedMinutes > best.focusedMinutes ? day : best), days[0]!)
  const peakHour = byHour.reduce((best, minutes, hour) => (minutes > (byHour[best] ?? 0) ? hour : best), 0)
  const followThrough = plannedMinutes > 0 ? focusedMinutes / plannedMinutes : 0
  const beforeFollowThrough = WEEK_BEFORE.focusedMinutes / WEEK_BEFORE.plannedMinutes
  return {
    days,
    plannedMinutes,
    focusedMinutes,
    tasksPlanned,
    tasksDone,
    sessionCount,
    longestSession,
    byCategory,
    bestDay,
    byHour,
    peakHour,
    followThrough,
    delta: {
      plannedMinutes: plannedMinutes - WEEK_BEFORE.plannedMinutes,
      focusedMinutes: focusedMinutes - WEEK_BEFORE.focusedMinutes,
      tasksDone: tasksDone - WEEK_BEFORE.tasksDone,
      followThroughPoints: Math.round((followThrough - beforeFollowThrough) * 100),
    },
  }
}

/** The week's categories by focus time, largest first, with their share of the week. */
export function categoryShares(summary: WeekSummary) {
  return CATEGORIES.map((category) => ({
    ...category,
    minutes: summary.byCategory[category.id],
    share: summary.focusedMinutes > 0 ? summary.byCategory[category.id] / summary.focusedMinutes : 0,
  })).toSorted((a, b) => b.minutes - a.minutes)
}

/** `+1h 20m`, `−35m`, `±0`: a signed difference in minutes. */
export function formatDeltaMinutes(minutes: number): string {
  const sign = minutes > 0 ? "+" : minutes < 0 ? "−" : "±"
  const whole = Math.abs(Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  const body = hours === 0 ? `${rest}m` : rest === 0 ? `${hours}h` : `${hours}h ${rest}m`
  return `${sign}${body}`
}
