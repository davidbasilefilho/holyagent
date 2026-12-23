"use client"

import { useEffect, useReducer, useState } from "react"

import {
  clamp,
  collision,
  DAY_END,
  DAY_START,
  nearestFree,
  nextFree,
  overlapReason,
  QUARTER,
  snap,
  spokenSpan,
} from "./plan"
import { INITIAL_STATE, reducePlanner } from "./planner"

/** The planner of one vision: its state, and a clock that ticks while the page is open. */
export const usePlanner = () => {
  const [state, dispatch] = useReducer(reducePlanner, INITIAL_STATE)
  const quick = state.fast && state.timer?.running === true
  useEffect(() => {
    let last = performance.now()
    const id = setInterval(
      () => {
        const time = performance.now()
        const seconds = (time - last) / 1000
        last = time
        dispatch({ type: "tick", seconds: Math.abs(seconds - 1) < 0.1 ? 1 : seconds })
      },
      quick ? 100 : 1000,
    )
    return () => clearInterval(id)
  }, [quick])
  return { state, dispatch }
}

export type Planner = ReturnType<typeof usePlanner>

/** Focuses the first visible element of `root` that matches, once the next frame has rendered. */
export const focusSoon = (selector: string) => {
  requestAnimationFrame(() => {
    const matches = [...document.querySelectorAll<HTMLElement>(selector)]
    matches.find((element) => element.getClientRects().length > 0)?.focus()
  })
}

export const taskSelector = (id: string) => `[data-focus-task="${id}"]`

/** Removes a task and hands the focus to the message that offers to put it back. */
export const removeTask = ({ dispatch }: Planner, id: string) => {
  dispatch({ type: "remove", id })
  focusSoon('[data-part="undo"]')
}

/** Sends a scheduled task back to the waiting tasks and follows it with the focus. */
export const unscheduleTask = ({ dispatch }: Planner, id: string) => {
  dispatch({ type: "unschedule", id })
  focusSoon(taskSelector(id))
}

/** Where a task would land if it were put down now. */
export interface Placement {
  readonly id: string
  readonly start: number
  /** Why it cannot land there, or null when it can. */
  readonly blocker: string | null
  readonly mode: "pointer" | "keys"
}

/**
 * The placing of a task on the timeline, by pointer or by keyboard. A strict placement refuses a
 * taken slot; otherwise a pointer placement slips to the nearest free slot within an hour.
 */
export const usePlacement = ({ state, dispatch }: Planner, strict = false) => {
  const [placement, setPlacement] = useState<Placement | null>(null)

  const resolve = (id: string, minutes: number, mode: Placement["mode"]): Placement | null => {
    const task = state.tasks.find((candidate) => candidate.id === id)
    if (task === undefined) return null
    const wanted = snap(minutes, task.duration)
    const free =
      strict || mode === "keys" ? null : nearestFree(state.tasks, id, task.duration, wanted, 60)
    const start = free ?? wanted
    const blocker = collision(state.tasks, id, start, task.duration)
    return { id, start, mode, blocker: blocker === undefined ? null : overlapReason(blocker) }
  }

  const change = (next: Placement | null) =>
    setPlacement((current) =>
      current !== null &&
      next !== null &&
      current.id === next.id &&
      current.start === next.start &&
      current.blocker === next.blocker &&
      current.mode === next.mode
        ? current
        : next,
    )

  const land = (target: Placement) => {
    if (target.blocker !== null) {
      dispatch({ type: "notify", text: target.blocker })
      return false
    }
    dispatch({ type: "schedule", id: target.id, start: target.start })
    return true
  }

  return {
    placement,
    /** Shows where a dragged task would land, or nothing while it is off the timeline. */
    point: (id: string, minutes: number | null) =>
      change(minutes === null ? null : resolve(id, minutes, "pointer")),
    /** Puts a dragged task down. Gives whether it landed. */
    drop: (id: string, minutes: number | null) => {
      const target = minutes === null ? null : resolve(id, minutes, "pointer")
      setPlacement(null)
      return target !== null && land(target)
    },
    /** Starts placing a task with the keyboard, at its own start or the next free one. */
    begin: (id: string) => {
      const task = state.tasks.find((candidate) => candidate.id === id)
      if (task === undefined) return
      const free = nextFree(state.tasks, id, task.duration, state.now / 60)
      change(resolve(id, task.start ?? free ?? DAY_START, "keys"))
      dispatch({ type: "select", id })
      focusSoon("[data-place-slider]")
    },
    /** Moves the keyboard placement to `start`. */
    moveTo: (start: number) => {
      if (placement !== null) change(resolve(placement.id, start, "keys"))
    },
    confirm: () => {
      if (placement === null || !land(placement)) return
      setPlacement(null)
      focusSoon(taskSelector(placement.id))
    },
    cancel: () => {
      if (placement?.mode === "keys") focusSoon(taskSelector(placement.id))
      setPlacement(null)
    },
  }
}

export type Placing = ReturnType<typeof usePlacement>

/**
 * The attributes of the element that places a task with the keyboard: a slider over the day, so a
 * screen reader reads each time as it moves. Arrows move a quarter, Page Up and Down an hour.
 */
export const placeSliderProps = (placing: Placing, title: string, duration: number) => {
  const { placement } = placing
  const start = placement?.start ?? DAY_START
  const last = DAY_END - duration
  const steps: Readonly<Record<string, number>> = {
    ArrowUp: start - QUARTER,
    ArrowLeft: start - QUARTER,
    ArrowDown: start + QUARTER,
    ArrowRight: start + QUARTER,
    PageUp: start - 60,
    PageDown: start + 60,
    Home: DAY_START,
    End: last,
  }
  return {
    role: "slider",
    tabIndex: 0,
    "data-place-slider": "",
    "aria-label": `Start time for ${title}`,
    "aria-valuemin": DAY_START,
    "aria-valuemax": last,
    "aria-valuenow": start,
    "aria-valuetext": `${spokenSpan(start, duration)}, ${placement?.blocker ?? "free"}`,
    onKeyDown: (event: React.KeyboardEvent) => {
      const next = steps[event.key]
      if (next !== undefined) placing.moveTo(clamp(next, DAY_START, last))
      else if (event.key === "Enter" || event.key === " ") placing.confirm()
      else if (event.key === "Escape") placing.cancel()
      else return
      event.preventDefault()
      event.stopPropagation()
    },
  } as const
}
