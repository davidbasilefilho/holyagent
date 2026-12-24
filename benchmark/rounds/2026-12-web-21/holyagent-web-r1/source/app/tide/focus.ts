import type { Task } from "./content"
import type { Focus, Plan } from "./plan"
import { dayStart, STEP, useSecond } from "./time"
import type { Tide } from "./use-tide"

/** What the timer of a task says now. Renders its component again each second. */
export const useReading = (task: Task | null, focus: Focus | null) => {
  const now = useSecond()
  const since = focus !== null && focus.taskId === task?.id ? focus.since : null
  const elapsed = (task?.focusedMs ?? 0) + (since === null ? 0 : Math.max(0, now - since))
  const total = (task?.minutes ?? 0) * 60_000
  return {
    elapsed,
    remaining: total - elapsed,
    share: total === 0 ? 0 : Math.min(1, elapsed / total),
  }
}

/** The focused time of the whole day so far, in minutes. Renders again each second. */
export const useFocusedToday = ({ tasks, focus }: Plan) => {
  const now = useSecond()
  const banked = tasks.reduce((sum, task) => sum + task.focusedMs, 0)
  const live = focus?.since ? Math.max(0, now - focus.since) : 0
  return (banked + live) / 60_000
}

/** The day's tasks with the running time already on them, renewed every quarter of a minute. */
export const useLiveTasks = ({ tasks, focus }: Plan) => {
  const now = Math.floor(useSecond() / 15_000) * 15_000
  if (!focus?.since) return tasks
  const live = Math.max(0, now - focus.since)
  return tasks.map((task) =>
    task.id === focus.taskId ? { ...task, focusedMs: task.focusedMs + live } : task,
  )
}

export const useMidnight = () => dayStart(useSecond())

/** The words of the one button that runs the timer. */
export const focusLabel = (tide: Tide, task: Task) => {
  if (tide.focus?.taskId !== task.id) return task.focusedMs > 0 ? "Continue focus" : "Start focus"
  return tide.running ? "Pause" : "Resume"
}

/** How many quarters of an hour a task has, and how many of them are focused through. */
export const quartersOf = (minutes: number, elapsedMs: number) => {
  const all = Math.round(minutes / STEP)
  const exact = Math.min(all, elapsedMs / (STEP * 60_000))
  return { all, exact, full: Math.floor(exact) }
}
