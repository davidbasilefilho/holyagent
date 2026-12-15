/** Constants and small helpers shared by the Ticker components. */

import type { CSSProperties } from "react"

import {
  DAY_END_MIN,
  DAY_START_MIN,
  type FocusBlock,
  type ReviewDay,
  type Task,
  type TaskTag,
} from "../../_tide/data"
import { clamp, formatDuration, minuteOfDay } from "../../_tide/time"

/** Width of one hour column on the timeline track, in pixels. Time runs left to right. */
export const HOUR_PX = 120
export const PX_PER_MIN = HOUR_PX / 60
/** Room left of 07:00 and right of 22:00 so focus rings are not clipped by the scroller. */
export const TRACK_PAD_PX = 8
export const TRACK_PX = (DAY_END_MIN - DAY_START_MIN) * PX_PER_MIN
/** Height of a task block and of the row it sits in, in pixels. */
export const BLOCK_PX = 36
export const ROW_PX = 56

/**
 * The task Start would focus on when nothing is selected: the first open task that is under way or
 * still ahead on the timeline, then the first open task in the queue, then the earliest open task.
 */
export function nextUp(
  scheduled: readonly Task[],
  unscheduled: readonly Task[],
  now: number | null,
): Task | null {
  const open = scheduled.filter((task) => !task.done)
  const nowMin = now === null ? null : minuteOfDay(now)
  const ahead =
    nowMin === null
      ? open[0]
      : open.find((task) => (task.start ?? DAY_START_MIN) + task.durationMin > nowMin)
  return ahead ?? unscheduled.find((task) => !task.done) ?? open[0] ?? null
}

/** Where a queued task is held by its drag ghost: the pointer sits this far inside the ghost's corner. */
export const GHOST_GRAB_X = 12
export const GHOST_GRAB_Y = 18

/** Pixels from the left of the track plane for a minute of the day. */
export function minuteToPx(minute: number): number {
  return (minute - DAY_START_MIN) * PX_PER_MIN
}

/** A style object that may carry CSS custom properties. */
export type CssVars = CSSProperties & { [name: `--${string}`]: string | number | undefined }

/** Short codes for the tags; each also has its own fill pattern in the CSS. */
export const TAG_CODES: Readonly<Record<TaskTag, string>> = {
  deep: "DEEP",
  meeting: "MEET",
  admin: "ADMIN",
  personal: "PERS",
  learning: "LEARN",
}

/** A character-block bar such as "█████░░░░░". */
export function blockBar(fraction: number, cells: number, rounding: "round" | "floor" = "round") {
  const scaled = clamp(fraction, 0, 1) * cells
  const filled = rounding === "round" ? Math.round(scaled) : Math.floor(scaled)
  return "█".repeat(filled) + "░".repeat(cells - filled)
}

/** "+1h 5m", "−58m" or "0m" for a change in minutes. */
export function formatDelta(minutes: number): string {
  const rounded = Math.round(minutes)
  if (rounded === 0) return "0m"
  return `${rounded > 0 ? "+" : "−"}${formatDuration(Math.abs(rounded))}`
}

/** "+8.5%", "−1.3%" for a ratio change, with one decimal. */
export function formatPercentChange(current: number, previous: number): string {
  if (previous === 0) return "n/a"
  const change = ((current - previous) / previous) * 100
  const rounded = Math.round(change * 10) / 10
  if (rounded === 0) return "0%"
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(1)}%`
}

/** The parts of a countdown readout, so the colon can blink on its own. */
export interface TimerParts {
  readonly sign: string
  /** Minutes, or hours and minutes ("1:05") once past an hour. */
  readonly head: string
  readonly seconds: string
  /** The spoken form: "24 minutes 59 seconds". */
  readonly spoken: string
}

/** Splits seconds left (negative once over time) into countdown digits; counts down with ceil. */
export function timerParts(secondsLeft: number): TimerParts {
  const shown = secondsLeft > 0 ? Math.ceil(secondsLeft) : -Math.floor(-secondsLeft)
  const abs = Math.abs(shown)
  const hours = Math.floor(abs / 3600)
  const minutes = Math.floor((abs % 3600) / 60)
  const seconds = abs % 60
  const head =
    hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}` : String(minutes).padStart(2, "0")
  const spokenParts: string[] = []
  if (hours > 0) spokenParts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`)
  if (minutes > 0 || hours > 0)
    spokenParts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`)
  spokenParts.push(`${seconds} ${seconds === 1 ? "second" : "seconds"}`)
  return {
    sign: shown < 0 ? "−" : "",
    head,
    seconds: String(seconds).padStart(2, "0"),
    spoken: spokenParts.join(" "),
  }
}

/** The first and last hour the heat strip shows: 07 to 21, one column for each hour. */
export const HEAT_FIRST_HOUR = DAY_START_MIN / 60
export const HEAT_HOURS = (DAY_END_MIN - DAY_START_MIN) / 60

/** Minutes of focus a day has in each hour column of the heat strip. */
export function focusByHour(day: ReviewDay): number[] {
  const minutes = Array.from({ length: HEAT_HOURS }, () => 0)
  const add = (block: FocusBlock) => {
    const end = block.startMin + block.durationMin
    for (let index = 0; index < HEAT_HOURS; index += 1) {
      const hourStart = (HEAT_FIRST_HOUR + index) * 60
      const overlap = Math.min(end, hourStart + 60) - Math.max(block.startMin, hourStart)
      if (overlap > 0) minutes[index] = (minutes[index] ?? 0) + overlap
    }
  }
  for (const block of day.blocks) add(block)
  return minutes
}

/** 0 for no focus, then 1 to 4 for each quarter hour of focus in the cell. */
export function heatLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0
  return Math.min(4, Math.ceil(minutes / 15)) as 1 | 2 | 3 | 4
}

export const HEAT_GLYPHS: Readonly<Record<0 | 1 | 2 | 3 | 4, string>> = {
  0: "",
  1: "░",
  2: "▒",
  3: "▓",
  4: "█",
}
