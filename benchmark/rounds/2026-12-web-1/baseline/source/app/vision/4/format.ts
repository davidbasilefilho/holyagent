import { SNAP_MINUTES, formatTimer, scheduledTasks, type Task, type TimelineWindow } from "../../../lib/tide"

/** `07`, `12`: two digits, for poster numerals. */
export function pad2(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, "0")
}

/** `6:10`: hours and minutes, for compact poster figures. */
export function hm(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`
}

/** The remaining-time readout: `24:59`, or `+3:12` once the plan is overrun. */
export function remainingText(ms: number): string {
  return ms < 0 ? `+${formatTimer(-ms)}` : formatTimer(ms)
}

/** How many em the giant digits of a readout take, so they can be sized to fill a width. */
export function readoutEms(text: string): number {
  let ems = 0
  for (const char of text) ems += char === ":" ? 0.3 : 0.62
  return Math.max(ems, 1)
}

/** The first free quarter hour from now that fits a task of `duration` minutes, inside the window. */
export function nextFreeStart(
  tasks: readonly Task[],
  ignoreId: string,
  duration: number,
  nowMinute: number,
  window: TimelineWindow,
): number {
  const busy = scheduledTasks(tasks).filter((task) => task.id !== ignoreId)
  const first = Math.max(window.start, Math.ceil(nowMinute / SNAP_MINUTES) * SNAP_MINUTES)
  for (let start = first; start + duration <= window.end; start += SNAP_MINUTES) {
    if (busy.every((task) => task.start + task.duration <= start || task.start >= start + duration)) return start
  }
  return Math.min(Math.max(first, window.start), Math.max(window.start, window.end - duration))
}
