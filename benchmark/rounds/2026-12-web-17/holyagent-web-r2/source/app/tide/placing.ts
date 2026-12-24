import { type KeyboardEvent, useState } from "react"

import type { Task } from "./data"
import { focusSoon, focusTaskSoon } from "./motion"
import { conflict, nearestFit, type Tide } from "./store"
import { clamp, DAY_END, DAY_START, SLOT, spanInWords } from "./time"

interface Options {
  /** Lets the preview stand on a taken place, where it says why it cannot land there. */
  readonly allowTaken?: boolean
  readonly orientation?: "horizontal" | "vertical"
  /** Runs as the task is set down, before the focus moves to it. */
  readonly onPlace?: () => void
}

/**
 * Putting a task on the timeline without dragging it: a preview that the arrow keys, two buttons
 * or a press on the timeline move, that Enter sets down and Escape gives up. The preview is a
 * slider, so a screen reader reads out each time it stops at.
 */
export const usePlacing = (
  tide: Tide,
  { allowTaken = false, orientation = "vertical", onPlace }: Options = {},
) => {
  const [preview, setPreview] = useState<{ taskId: string; start: number } | null>(null)
  const task = tide.tasks.find(({ id, done }) => id === preview?.taskId && !done)
  const start = task === undefined ? 0 : (preview?.start ?? 0)
  const blocker =
    task === undefined ? undefined : conflict(tide.tasks, start, task.minutes, task.id)

  const begin = (next: Task) => {
    const first =
      next.start ?? nearestFit(tide.tasks, Math.ceil(tide.minute / SLOT) * SLOT, next.minutes)
    if (first === null) {
      tide.notify(`No free ${next.minutes} minutes are left today for ${next.title}`)
      return
    }
    tide.select(next.id)
    setPreview({ taskId: next.id, start: first })
    focusSoon("[data-placing]")
  }
  const moveTo = (minute: number) => {
    if (task === undefined) return
    const wanted = clamp(minute, DAY_START, DAY_END - task.minutes)
    const next = allowTaken ? wanted : nearestFit(tide.tasks, wanted, task.minutes, task.id)
    if (next !== null) setPreview({ taskId: task.id, start: next })
  }
  /** Moves the preview on or back: to the next slot, or past what is taken to the next free one. */
  const step = (direction: 1 | -1, slots = 1) => {
    if (task === undefined) return
    const last = DAY_END - task.minutes
    let next = clamp(start + direction * slots * SLOT, DAY_START, last)
    if (!allowTaken) {
      while (conflict(tide.tasks, next, task.minutes, task.id) !== undefined) {
        next += direction * SLOT
        if (next < DAY_START || next > last) return
      }
    }
    setPreview({ taskId: task.id, start: next })
  }
  const cancel = () => {
    if (task === undefined) return
    setPreview(null)
    tide.say(`${task.title} stays where it was`)
    focusTaskSoon(task.id)
  }
  const place = () => {
    if (task === undefined) return
    if (blocker !== undefined) {
      tide.say(`${task.title} cannot go there, it would overlap ${blocker.title}`)
      return
    }
    setPreview(null)
    onPlace?.()
    tide.schedule(task, start)
    focusTaskSoon(task.id)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowUp: () => step(orientation === "vertical" ? -1 : 1),
      ArrowDown: () => step(orientation === "vertical" ? 1 : -1),
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      PageUp: () => step(-1, 4),
      PageDown: () => step(1, 4),
      Home: () => moveTo(DAY_START),
      End: () => moveTo(DAY_END),
      Enter: place,
      " ": place,
      Escape: cancel,
    }
    const run = keys[event.key]
    if (run === undefined) return
    event.preventDefault()
    run()
  }

  return {
    task,
    start,
    blocker,
    begin,
    moveTo,
    step,
    place,
    cancel,
    /** What makes the preview on the timeline a slider that takes the keyboard. */
    sliderProps:
      task === undefined
        ? {}
        : ({
            "data-placing": "",
            role: "slider",
            tabIndex: 0,
            "aria-label": `Start of ${task.title}`,
            "aria-orientation": orientation,
            "aria-valuemin": DAY_START,
            "aria-valuemax": DAY_END - task.minutes,
            "aria-valuenow": start,
            "aria-valuetext": `${spanInWords(start, task.minutes)}${
              blocker === undefined ? "" : `, taken by ${blocker.title}`
            }. Enter places it, Escape cancels.`,
            onKeyDown,
          } as const),
  }
}

/** What {@link usePlacing} gives a vision. */
export type Placing = ReturnType<typeof usePlacing>
