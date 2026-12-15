/** Time helpers shared by the visions. Times are minutes since midnight. */

import { DAY_END_MIN, DAY_START_MIN, SNAP_MIN } from "./data"

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Rounds a minute to the snap grid. */
export function snap(minute: number, step: number = SNAP_MIN): number {
  return Math.round(minute / step) * step
}

/** Snaps a start and keeps the whole task inside the day window. */
export function placeStart(
  minute: number,
  durationMin: number,
  dayStart: number = DAY_START_MIN,
  dayEnd: number = DAY_END_MIN,
): number {
  return clamp(snap(minute), dayStart, Math.max(dayStart, dayEnd - durationMin))
}

/** "09:30" (24-hour) or "9:30 am" (12-hour). */
export function formatClock(minute: number, style: "24h" | "12h" = "24h"): string {
  const total = ((Math.round(minute) % 1440) + 1440) % 1440
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  const mm = String(minutes).padStart(2, "0")
  if (style === "24h") return `${String(hours).padStart(2, "0")}:${mm}`
  const suffix = hours < 12 ? "am" : "pm"
  const h12 = hours % 12 === 0 ? 12 : hours % 12
  return `${h12}:${mm} ${suffix}`
}

/** "45m", "1h", "1h 30m". */
export function formatDuration(totalMin: number): string {
  const rounded = Math.max(0, Math.round(totalMin))
  const hours = Math.floor(rounded / 60)
  const minutes = rounded % 60
  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

/** The spoken form for screen readers: "1 hour 30 minutes". */
export function speakDuration(totalMin: number): string {
  const rounded = Math.max(0, Math.round(totalMin))
  const hours = Math.floor(rounded / 60)
  const minutes = rounded % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`)
  if (minutes > 0 || hours === 0) parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`)
  return parts.join(" ")
}

/** A countdown or stopwatch readout: "4:05", "24:59", "1:02:03". Negative values get a minus. */
export function formatTimer(totalSec: number): string {
  const sign = totalSec < 0 ? "−" : ""
  const abs = Math.floor(Math.abs(totalSec))
  const hours = Math.floor(abs / 3600)
  const minutes = Math.floor((abs % 3600) / 60)
  const seconds = abs % 60
  const ss = String(seconds).padStart(2, "0")
  if (hours > 0) return `${sign}${hours}:${String(minutes).padStart(2, "0")}:${ss}`
  return `${sign}${minutes}:${ss}`
}

/** Minutes since midnight of a timestamp, in the viewer's time zone. */
export function minuteOfDay(timestampMs: number): number {
  const date = new Date(timestampMs)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

/** The hours a timeline labels, from the first full hour to the last. */
export function hoursBetween(
  dayStart: number = DAY_START_MIN,
  dayEnd: number = DAY_END_MIN,
): number[] {
  const hours: number[] = []
  for (let minute = Math.ceil(dayStart / 60) * 60; minute <= dayEnd; minute += 60) {
    hours.push(minute)
  }
  return hours
}
