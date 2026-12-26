import { DAY_END, DAY_START, type Task, type TaskKind } from "../../tide/data"
import { formatClock, overlaps, snap } from "../../tide/time"

/** The minutes the coast covers, from waking (07:00) to sleep (23:00). */
export const SPAN = DAY_END - DAY_START

export const KIND_LABEL: Record<TaskKind, string> = {
  deep: "Deep work",
  admin: "Admin",
  meeting: "Meeting",
  personal: "Personal",
  errand: "Errand",
  health: "Health",
}

/** The grid every stone start sits on, in minutes. */
const GRID = 15

/**
 * The least stretch of sand a stone keeps for its label, in minutes. A short stone with another
 * close behind it moves to a lane of its own, so its label is never squeezed to a few letters.
 */
export const LABEL_MINUTES = 60

/** The latest start on the grid at which a task of `minutes` still ends by the day's end. */
export function latestStart(minutes: number): number {
  return Math.max(DAY_START, Math.floor((DAY_END - minutes) / GRID) * GRID)
}

/** A stone on the coast: its task, the lane it rests in and how far its label may reach. */
export interface Placed {
  readonly task: Task
  readonly lane: number
  /** Minutes of sand from the stone's start to the next stone in its lane (or the day's end). */
  readonly reach: number
}

/**
 * Lays the scheduled stones into lanes so overlapping tasks never cover each other: each stone
 * takes the lowest lane that is free at its start.
 */
export function placeStones(scheduled: readonly Task[]): {
  readonly placed: readonly Placed[]
  readonly lanes: number
} {
  const laneEnds: number[] = []
  const lanesOf = scheduled.map((task) => {
    const start = task.start ?? DAY_START
    let lane = laneEnds.findIndex((end) => end <= start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(0)
    }
    laneEnds[lane] = start + Math.max(task.minutes, LABEL_MINUTES)
    return lane
  })
  const placed = scheduled.map((task, index) => {
    const lane = lanesOf[index] ?? 0
    const start = task.start ?? DAY_START
    const next = scheduled.find(
      (other, otherIndex) =>
        otherIndex > index && lanesOf[otherIndex] === lane && (other.start ?? 0) >= start,
    )
    const reach = Math.max(task.minutes, (next?.start ?? DAY_END) - start)
    return { task, lane, reach }
  })
  return { placed, lanes: Math.max(1, laneEnds.length) }
}

/** Keeps a start on the 15-minute grid, inside the waking day, with the whole task before its end. */
export function clampStart(minutes: number, length: number): number {
  return Math.min(latestStart(length), Math.max(DAY_START, snap(minutes, GRID)))
}

/** The scheduled tasks, other than `id`, that a stone at `start` would overlap. */
export function clashes(
  scheduled: readonly Task[],
  id: string,
  start: number,
  minutes: number,
): readonly Task[] {
  return scheduled.filter(
    (task) => task.id !== id && overlaps(start, minutes, task.start ?? 0, task.minutes),
  )
}

/** The lane a preview at `start` would rest in, kept within the lanes already drawn. */
export function previewLane(
  placed: readonly Placed[],
  lanes: number,
  id: string,
  start: number,
  minutes: number,
): number {
  for (let lane = 0; lane < lanes; lane += 1) {
    const busy = placed.some(
      (stone) =>
        stone.lane === lane &&
        stone.task.id !== id &&
        overlaps(
          start,
          Math.max(minutes, LABEL_MINUTES),
          stone.task.start ?? 0,
          Math.max(stone.task.minutes, LABEL_MINUTES),
        ),
    )
    if (!busy) return lane
  }
  return lanes - 1
}

/** "9:00 to 10:30" for a task's span on the coast. */
export function spanText(start: number, minutes: number): string {
  return `${formatClock(start)} to ${formatClock(start + minutes)}`
}
