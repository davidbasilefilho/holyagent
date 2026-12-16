"use client"

import { formatDuration, todaySummary, type Task } from "../../tide/data"
import { useFocusProgress, type TimerState } from "../../tide/use-tide"
import { TideFill } from "./tide-fill"

import styles from "./day-summary.module.css"

/** How far the day's tide has come in, in words. */
function phaseOf(focusedMinutes: number, plannedMinutes: number): string {
  if (focusedMinutes <= 0) return "Low water"
  if (plannedMinutes > 0 && focusedMinutes >= plannedMinutes) return "High water"
  return focusedMinutes / Math.max(plannedMinutes, 1) < 0.6 ? "Tide coming in" : "Near high water"
}

/** The day as a tide: focused time against planned time, as a gauge and as words. */
export function DaySummary({
  tasks,
  timer,
  activeTask,
}: {
  readonly tasks: readonly Task[]
  readonly timer: TimerState
  readonly activeTask: Task | null
}) {
  const summary = todaySummary(tasks)
  // The running stretch is not banked into the task yet, so add it for a live gauge.
  const progress = useFocusProgress(activeTask, timer)
  const running = progress.focusedMs - (activeTask?.focusedMs ?? 0)
  const focused = summary.focusedMinutes + Math.floor(running / 60_000)
  const ratio = summary.plannedMinutes === 0 ? 0 : Math.min(1, focused / summary.plannedMinutes)

  return (
    <div className={styles.tide}>
      <p className={styles.phase}>{phaseOf(focused, summary.plannedMinutes)}</p>
      <div className={styles.gauge} aria-hidden="true">
        <TideFill fraction={ratio} lapping={timer.status === "running"} />
      </div>
      <p className={styles.figures}>
        <strong>{formatDuration(focused)}</strong> focused of{" "}
        <strong>{formatDuration(summary.plannedMinutes)}</strong> planned. {summary.tasksDone} of{" "}
        {tasks.length} tasks done.
      </p>
    </div>
  )
}
