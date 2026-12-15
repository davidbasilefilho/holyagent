"use client"

import { formatDuration, type Task, taskRemainingMs, useTide } from "../../../lib/tide"

export interface FocusActions {
  readonly start: (task: Task) => void
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
}

/** Focus timer actions that also tell screen readers what happened. */
export function useFocusActions(): FocusActions {
  const tide = useTide()
  return {
    start: (task) => {
      const left = Math.max(0, Math.round(taskRemainingMs(task, null, null) / 60_000))
      tide.startFocus(task.id)
      tide.announce(
        `Focus started on ${task.title}. ${left > 0 ? `${formatDuration(left)} left.` : "Planned time is used up."}`,
      )
    },
    pause: () => {
      tide.pauseFocus()
      tide.announce("Focus paused.")
    },
    resume: () => {
      tide.resumeFocus()
      tide.announce("Focus resumed.")
    },
    stop: () => {
      const task = tide.focus ? tide.getTask(tide.focus.taskId) : undefined
      tide.stopFocus()
      tide.announce(task ? `Focus on ${task.title} stopped. Time saved.` : "Focus stopped.")
    },
  }
}
