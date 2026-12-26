"use client"

import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconRotate2,
  IconTrash,
} from "@tabler/icons-react"
import { flushSync } from "react-dom"

import type { Task } from "./model"
import type { Placing } from "./placing"
import { focusSoon, focusTask, type Planner } from "./planner"

export interface TaskAction {
  readonly key: "start" | "done" | "move" | "back" | "edit" | "remove"
  readonly label: string
  readonly icon: typeof IconCheck
  readonly run: () => void
}

/** What can be done to a task now, in one order and with one name each. */
export const actionsFor = ({
  task,
  planner,
  placing,
  place,
  back,
  onEdit,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly placing: Placing
  /** What the vision calls putting a waiting task on its timeline. */
  readonly place: string
  /** What the vision calls sending a task back to its list. */
  readonly back: string
  readonly onEdit: (task: Task) => void
}): ReadonlyArray<TaskAction> => {
  const isRunning = planner.running && planner.active?.id === task.id
  const isPaused = !isRunning && planner.active?.id === task.id
  return [
    isRunning
      ? { key: "start", label: "Pause", icon: IconPlayerPause, run: planner.pause }
      : {
          key: "start",
          label: isPaused ? "Resume" : "Start focus",
          icon: IconPlayerPlay,
          run: () => {
            planner.start(task.id)
            if (task.start === null) focusTask(task.id)
          },
        },
    {
      key: "done",
      label: task.done ? "Reopen" : "Done",
      icon: task.done ? IconRotate2 : IconCheck,
      run: () => planner.toggleDone(task.id),
    },
    ...(task.done
      ? []
      : [
          {
            key: "move" as const,
            label: task.start === null ? place : "Move",
            icon: IconArrowsMove,
            run: () => placing.begin(task.id),
          },
        ]),
    ...(task.start === null
      ? []
      : [
          {
            key: "back" as const,
            label: back,
            icon: IconArrowBackUp,
            run: () => {
              planner.unschedule(task.id)
              focusTask(task.id)
            },
          },
        ]),
    { key: "edit", label: "Edit", icon: IconPencil, run: () => onEdit(task) },
    {
      key: "remove",
      label: "Remove",
      icon: IconTrash,
      run: () => {
        const group = task.start === null ? planner.waiting : planner.scheduled
        const index = group.findIndex(({ id }) => id === task.id)
        const neighbor = group[index + 1] ?? group[index - 1]
        planner.remove(task.id)
        if (neighbor === undefined) focusSoon("[data-add]")
        else focusTask(neighbor.id)
      },
    },
  ]
}

/**
 * Changes the view inside a browser view transition, so the old view leaves as the new one comes
 * in. Each vision draws the movement; without support, or with reduced motion, the change is
 * immediate.
 */
export const changeView = (update: () => void, direction: "forward" | "back" = "forward") => {
  if (
    typeof document.startViewTransition !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return update()
  document.documentElement.dataset["direction"] = direction
  const transition = document.startViewTransition(() => flushSync(update))
  // A newer change skips an older one, which is no error.
  const ignore = () => undefined
  transition.ready.catch(ignore)
  transition.finished.catch(ignore)
  transition.updateCallbackDone.catch(ignore)
}
