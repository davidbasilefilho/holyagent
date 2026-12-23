"use client"

import { useState } from "react"

import { SLOT } from "./data"
import { conflictAt, firstFree, focusSoon, inDay, isFree, type Planner } from "./planner"
import { clockTime, span } from "./time"

/**
 * The way to schedule without dragging: a task is held over the day, moved in quarter hours with
 * the arrow keys or buttons and put down with Enter. `skip` jumps over taken time, `block` passes
 * over it and says what is in the way. `vertical` is how many quarters the up and down arrows
 * move, for a view whose rows are longer than one quarter.
 */
export const usePlacing = (planner: Planner, rule: "skip" | "block", vertical = 1) => {
  const [held, setHeld] = useState<{ readonly id: string; readonly start: number } | null>(null)
  const task = held === null ? undefined : planner.tasks.find((other) => other.id === held.id)

  const begin = (id: string) => {
    const wanted = planner.tasks.find((other) => other.id === id)
    if (wanted === undefined) return
    const start = wanted.start ?? firstFree(planner.tasks, planner.now, wanted.minutes, id)
    if (start === null) return planner.say(`The day has no room left for ${wanted.title}.`)
    planner.select(id)
    setHeld({ id, start })
    // The view brings the place itself into sight, which the focus must not undo.
    focusSoon("[data-placing-confirm]", true)
  }

  const cancel = () => {
    if (held !== null) focusSoon(`[data-task="${CSS.escape(held.id)}"]`)
    setHeld(null)
  }

  if (held === null || task === undefined || task.done)
    return {
      held: null,
      begin,
      cancel,
      move: (_steps: number) => undefined,
      confirm: () => undefined,
      onKeyDown: (_event: KeyboardEvent) => undefined,
    }

  const conflict = conflictAt(planner.tasks, held.start, task.minutes, task.id)

  const move = (steps: number) => {
    let start = held.start + steps * SLOT
    if (rule === "skip")
      while (inDay(start, task.minutes) && !isFree(planner.tasks, start, task.minutes, task.id))
        start += Math.sign(steps) * SLOT
    if (inDay(start, task.minutes)) setHeld({ id: task.id, start })
  }

  const confirm = () => {
    if (conflict !== undefined)
      return planner.say(
        `${task.title} does not fit at ${clockTime(held.start)}: it would overlap ${conflict.title}.`,
      )
    planner.schedule(task.id, held.start)
    focusSoon(`[data-task="${CSS.escape(task.id)}"]`)
    setHeld(null)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof Element && event.target.closest("input, [role=dialog]") !== null)
      return
    const steps = {
      ArrowUp: -vertical,
      ArrowLeft: -1,
      ArrowDown: vertical,
      ArrowRight: 1,
      PageUp: -4,
      PageDown: 4,
    }[event.key]
    if (steps !== undefined) {
      event.preventDefault()
      move(steps)
    } else if (event.key === "Escape") {
      event.preventDefault()
      cancel()
    }
  }

  return {
    held: {
      task,
      start: held.start,
      conflict,
      /** What a drop here does, in words. */
      text:
        conflict === undefined
          ? span(held.start, task.minutes)
          : `${span(held.start, task.minutes)} overlaps ${conflict.title}`,
    },
    begin,
    cancel,
    move,
    confirm,
    onKeyDown,
  }
}

export type Placing = ReturnType<typeof usePlacing>
