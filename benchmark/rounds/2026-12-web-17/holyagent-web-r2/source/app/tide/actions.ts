import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconClockPlus,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconRotate,
  IconTrash,
  type TablerIcon,
} from "@tabler/icons-react"

import type { Task } from "./data"
import { focusSoon, focusTaskSoon } from "./motion"
import { remaining, type Tide } from "./store"
import { duration } from "./time"

/** One thing to do with a task: its words, its icon and what it does. */
export interface TaskAction {
  readonly key: string
  readonly label: string
  readonly Icon: TablerIcon
  readonly run: () => void
}

/**
 * The timer's controls for a task as it stands: start, pause or resume, or a quarter of an hour
 * more once its time is up, then stop and the five minutes the timer missed. A vision marks the
 * button of each with `data-action`, so the focus can return to the first after a stop.
 */
export const timerActions = (tide: Tide, task: Task): ReadonlyArray<TaskAction> => {
  const isOnTimer = tide.focus?.taskId === task.id
  const isRunning = isOnTimer && tide.focus?.running === true
  if (task.done) {
    return [{ key: "run", label: "Reopen", Icon: IconRotate, run: () => tide.toggleDone(task) }]
  }
  if (remaining(task) === 0) {
    return [
      { key: "run", label: "Mark done", Icon: IconCheck, run: () => tide.toggleDone(task) },
      { key: "extend", label: "Add 15 min", Icon: IconClockPlus, run: () => tide.extend(task) },
    ]
  }
  const run: TaskAction = isRunning
    ? { key: "run", label: "Pause", Icon: IconPlayerPause, run: tide.pause }
    : {
        key: "run",
        label: isOnTimer || task.focused >= 60 ? "Resume focus" : "Start focus",
        Icon: IconPlayerPlay,
        run: () => tide.start(task),
      }
  if (!isOnTimer) return [run]
  return [
    run,
    {
      key: "stop",
      label: "Stop",
      Icon: IconPlayerStop,
      run: () => {
        tide.stop()
        focusSoon("[data-action=run]")
      },
    },
    {
      key: "five",
      label: "Count 5 min",
      Icon: IconClockPlus,
      run: () => tide.logFive(task),
    },
  ]
}

/** How a vision names and handles the actions that depend on its layout. */
export interface TaskActionOptions {
  readonly edit: (task: Task) => void
  readonly place: (task: Task) => void
  /** Such as `Back to inbox`. */
  readonly shelveLabel: string
  /** Such as `Place on timeline`. */
  readonly placeLabel: string
  /** A selector for where the keyboard focus goes once the task is gone. */
  readonly afterRemove: string
}

/** Everything else to do with a task: done, move or place, back to waiting, edit and remove. */
export const taskActions = (
  tide: Tide,
  task: Task,
  { edit, place, shelveLabel, placeLabel, afterRemove }: TaskActionOptions,
): ReadonlyArray<TaskAction> => {
  const move: TaskAction = {
    key: "move",
    label: task.start === null ? placeLabel : "Move",
    Icon: IconArrowsMove,
    run: () => place(task),
  }
  const shelve: TaskAction = {
    key: "shelve",
    label: shelveLabel,
    Icon: IconArrowBackUp,
    run: () => {
      tide.unschedule(task)
      focusTaskSoon(task.id)
    },
  }
  return [
    {
      key: "done",
      label: task.done ? "Reopen" : "Mark done",
      Icon: task.done ? IconRotate : IconCheck,
      run: () => tide.toggleDone(task),
    },
    ...(task.done ? [] : [move]),
    ...(task.start === null || task.done ? [] : [shelve]),
    { key: "edit", label: "Edit", Icon: IconPencil, run: () => edit(task) },
    {
      key: "remove",
      label: "Remove",
      Icon: IconTrash,
      run: () => {
        tide.remove(task)
        focusSoon(afterRemove)
      },
    },
  ]
}

/** What the timer is doing with a task, in words. */
export const timerStatus = (tide: Tide, task: Task) => {
  if (task.done) return "Done"
  if (remaining(task) === 0) return "Planned time is up"
  if (tide.focus?.taskId === task.id) return tide.focus.running ? "Focusing" : "Paused"
  return task.focused >= 60 ? `${duration(task.focused / 60)} focused so far` : "Ready to start"
}
