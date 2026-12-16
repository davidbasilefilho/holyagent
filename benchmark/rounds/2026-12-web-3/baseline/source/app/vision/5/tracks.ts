import {
  type TagId,
  type Task,
  type TimerState,
  focusedMs,
  formatClock,
  TAG_LABEL,
} from "../../../lib/tide"

/** The four tracks of the signal box, one per kind of task, top to bottom. */
export interface Track {
  readonly id: TagId
  readonly number: number
  /** The track's name on the diagram. */
  readonly name: string
  /** A short name for narrow screens. */
  readonly short: string
}

export const TRACKS: readonly Track[] = [
  { id: "deep", number: 1, name: "Deep work", short: "Deep" },
  { id: "meet", number: 2, name: "Meetings", short: "Meet" },
  { id: "admin", number: 3, name: "Admin", short: "Admin" },
  { id: "life", number: 4, name: "Personal", short: "Life" },
]

export const TRACK_BY_ID: Readonly<Record<TagId, Track>> = {
  deep: TRACKS[0]!,
  meet: TRACKS[1]!,
  admin: TRACKS[2]!,
  life: TRACKS[3]!,
}

/** `"Track 1, deep work"`: how a track is named in sentences. */
export function trackPhrase(tag: TagId): string {
  return `track ${TRACK_BY_ID[tag].number}, ${TAG_LABEL[tag].toLowerCase()}`
}

/** `"09:30 to 11:00"`. */
export function spanPhrase(start: number, duration: number): string {
  return `${formatClock(start)} to ${formatClock(start + duration)}`
}

/** The accessible name of a train on the diagram. */
export function trainName(task: Task, timer: TimerState, now: number | null): string {
  const parts: string[] = []
  if (task.start !== null) parts.push(spanPhrase(task.start, task.duration))
  parts.push(task.title, TAG_LABEL[task.tag].toLowerCase())
  const focused = Math.floor(focusedMs(task, timer, now) / 60_000)
  parts.push(`${focused} of ${task.duration} minutes focused`)
  if (timer.taskId === task.id) parts.push(timer.status === "paused" ? "timer paused" : "timing now")
  if (task.done) parts.push("done")
  return parts.join(", ")
}

/** Minutes as `"45"` + `"min"`, or `"1:30"` + `"h"` for the board's duration column. */
export function boardDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, "0")}`
}
