import {
  formatClock,
  formatDuration,
  focusedMs,
  remainingMs,
  TAG_LABEL,
  type Task,
  type TideState,
  type TimerState,
} from "../../../lib/tide"

/** One XP per planned minute. */
export const xpOf = (task: Task) => task.duration

export function xpTotals(tasks: readonly Task[]) {
  let earned = 0
  let available = 0
  for (const task of tasks) {
    available += xpOf(task)
    if (task.done) earned += xpOf(task)
  }
  return { earned, available }
}

/** The quest the HUD offers to time when the timer is idle. */
export function nextQuest(state: TideState, nowMin: number | null): Task | undefined {
  const open = state.tasks.filter((task) => !task.done)
  const scheduled = open
    .filter((task): task is Task & { start: number } => task.start !== null)
    .toSorted((a, b) => a.start - b.start)
  if (nowMin !== null) {
    const current = scheduled.find((task) => task.start + task.duration > nowMin)
    if (current) return current
  }
  return scheduled[0] ?? open[0]
}

/** "Level 350": the day of the year. */
export function dayOfYear(epochMs: number): number {
  const date = new Date(epochMs)
  const start = new Date(date.getFullYear(), 0, 0)
  return Math.floor((date.getTime() - start.getTime()) / 86_400_000)
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

/** The accessible name of a quest block on the track. */
export function blockName(task: Task, timer: TimerState, now: number | null): string {
  const start = task.start ?? 0
  const focusedMin = Math.floor(focusedMs(task, timer, now) / 60_000)
  const parts = [
    `${formatClock(start)} to ${formatClock(start + task.duration)}`,
    task.title,
    TAG_LABEL[task.tag].toLowerCase(),
    `${focusedMin} of ${plural(task.duration, "minute")} focused`,
  ]
  if (timer.taskId === task.id) {
    const left = remainingMs(task, timer, now)
    const mins = Math.floor(Math.abs(left) / 60_000)
    parts.push(
      `focus ${timer.status === "running" ? "running" : "paused"}, ${
        left >= 0 ? `${plural(mins, "minute")} left` : `${plural(mins, "minute")} over`
      }`,
    )
  }
  if (task.done) parts.push(`done, ${xpOf(task)} XP earned`)
  else parts.push(`worth ${xpOf(task)} XP`)
  return parts.join(", ")
}

export function cardName(task: Task): string {
  return `Move ${task.title}, ${TAG_LABEL[task.tag].toLowerCase()}, ${formatDuration(task.duration)}${
    task.done ? ", done" : ""
  }`
}
