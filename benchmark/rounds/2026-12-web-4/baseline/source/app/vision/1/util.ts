import type { Task } from "../../../lib/tide/data"
import { clock24, durationLong } from "../../../lib/tide/format"

/** "4 h 10", "5 h", "45 min": the short, calm duration Shoreline uses in its tallies. */
export function hm(minutes: number): string {
  const whole = Math.round(minutes)
  const hours = Math.floor(whole / 60)
  const mins = whole % 60
  if (hours === 0) return `${mins} min`
  if (mins === 0) return `${hours} h`
  return `${hours} h ${String(mins).padStart(2, "0")}`
}

/** "13:15", or "midnight" at either end of the day. */
export function clock(minutes: number): string {
  return minutes <= 0 || minutes >= 24 * 60 ? "midnight" : clock24(minutes)
}

/** "13:15 to 14:00". */
export function span(start: number, duration: number): string {
  return `${clock24(start)} to ${clock(start + duration)}`
}

/** The parts of the big remaining-time figure: number and unit pairs, rounded up. */
export function remainingParts(ms: number): { value: string; unit: string }[] {
  if (ms <= 0) return [{ value: "0", unit: "min" }]
  if (ms < 60_000) return [{ value: String(Math.ceil(ms / 1000)), unit: "s" }]
  const minutes = Math.ceil(ms / 60_000)
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (hours === 0) return [{ value: String(mins), unit: "min" }]
  if (mins === 0) return [{ value: String(hours), unit: "h" }]
  return [
    { value: String(hours), unit: "h" },
    { value: String(mins), unit: "min" },
  ]
}

/** Remaining time in words for screen readers, rounded up to the minute. */
export function remainingWords(ms: number): string {
  if (ms < 60_000) return "less than a minute"
  return durationLong(Math.ceil(ms / 60_000))
}

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

/** A stable, slightly irregular pebble outline for a task, as a CSS border-radius. */
export function pebbleRadius(id: string, height: number): string {
  const seed = hash(id)
  const pick = (shift: number, spread: number) => {
    const unit = ((seed >>> shift) & 0xff) / 255
    return Math.round(height * (0.36 + unit * spread))
  }
  const h = [pick(0, 0.2), pick(4, 0.2), pick(8, 0.2), pick(12, 0.2)]
  const v = [pick(16, 0.16), pick(20, 0.16), pick(24, 0.16), pick(28, 0.16)]
  return `${h.join("px ")}px / ${v.join("px ")}px`
}

/** A small, stable tilt in degrees for pebbles waiting above the waterline. */
export function pebbleTilt(id: string): number {
  const unit = (hash(`${id}-tilt`) % 1000) / 1000
  return Math.round((unit * 3.2 - 1.6) * 10) / 10
}

/** A description of a task for screen readers. */
export function taskLabel(task: Task, focusedMinutes: number): string {
  const parts = [task.title]
  if (task.start !== null) parts.push(span(task.start, task.duration))
  else parts.push("above the waterline, not scheduled")
  parts.push(durationLong(task.duration))
  if (focusedMinutes >= 1) parts.push(`${durationLong(Math.floor(focusedMinutes))} focused`)
  if (task.done) parts.push("done")
  return parts.join(", ")
}

/** "December 13 to 19" or "November 29 to December 5". */
export function weekRange(first: Date, last: Date): string {
  const month = (date: Date) => date.toLocaleDateString("en-US", { month: "long" })
  if (first.getMonth() === last.getMonth()) {
    return `${month(first)} ${first.getDate()} to ${last.getDate()}`
  }
  return `${month(first)} ${first.getDate()} to ${month(last)} ${last.getDate()}`
}

export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(" ")
}
