import type { CSSProperties } from "react"

import { DAY_END_MIN, DAY_START_MIN } from "../../_tide/data"

/** Pixels the ledger spends on one minute: 90 px an hour, so a quarter hour is 22.5 px. */
export const PX_PER_MIN = 1.5
export const LEDGER_HEIGHT = (DAY_END_MIN - DAY_START_MIN) * PX_PER_MIN

/** The offset from the top of the ledger of a minute of the day. */
export function minuteToY(minute: number): number {
  return (minute - DAY_START_MIN) * PX_PER_MIN
}

/** Inline style that carries CSS custom properties. */
export type CssVars = CSSProperties & Record<`--${string}`, string | number | undefined>

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

/** The weekday and the date of a timestamp, as the two lines of a newspaper dateline. */
export function dateline(now: number): { readonly weekday: string; readonly date: string } {
  const date = new Date(now)
  return {
    weekday: WEEKDAYS[date.getDay()] ?? "",
    date: `${date.getDate()} ${MONTHS[date.getMonth()] ?? ""} ${date.getFullYear()}`,
  }
}

/** The edition number is the day of the year, so every day's paper has its own. */
export function editionNumber(now: number): number {
  const date = new Date(now)
  const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  const newYear = Date.UTC(date.getFullYear(), 0, 1)
  return Math.round((today - newYear) / 86_400_000) + 1
}

/** The Monday to Sunday week before the one that contains `now`, e.g. "7–13 December". */
export function lastWeekRange(now: number): string {
  const date = new Date(now)
  const sinceMonday = (date.getDay() + 6) % 7
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - sinceMonday - 7)
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)
  const sundayMonth = MONTHS[sunday.getMonth()] ?? ""
  if (monday.getMonth() === sunday.getMonth()) {
    return `${monday.getDate()}–${sunday.getDate()} ${sundayMonth}`
  }
  return `${monday.getDate()} ${MONTHS[monday.getMonth()] ?? ""} – ${sunday.getDate()} ${sundayMonth}`
}

/** "+8.5%" or "−1.3%", with a true minus sign. */
export function formatPercentChange(current: number, previous: number): string {
  if (previous === 0) return "n/a"
  const change = ((current - previous) / previous) * 100
  const rounded = Math.round(Math.abs(change) * 10) / 10
  if (rounded === 0) return "level"
  return `${change > 0 ? "+" : "−"}${rounded}%`
}
