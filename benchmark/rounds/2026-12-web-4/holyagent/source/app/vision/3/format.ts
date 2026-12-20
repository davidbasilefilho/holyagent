import { formatClock, speakDuration } from "../../tide/time"

/** A clock time that prints the end of the day as 24:00, where `formatClock` wraps it to 0:00. */
export function formatEnd(minutes: number): string {
  return minutes >= 1440 ? "24:00" : formatClock(minutes)
}

/** "9:00 to 10:30" for a task that starts at `start` and runs `minutes`. */
export function formatRange(start: number, minutes: number): string {
  return `${formatClock(start)} to ${formatEnd(start + minutes)}`
}

/** A span of focus time for a sentence: "less than a minute" instead of "0 minutes". */
export function speakSession(ms: number): string {
  const minutes = Math.round(ms / 60_000)
  return minutes < 1 ? "less than a minute" : speakDuration(minutes)
}
