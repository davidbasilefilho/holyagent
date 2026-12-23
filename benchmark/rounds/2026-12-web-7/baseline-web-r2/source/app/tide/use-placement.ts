import { type PointerEvent as ReactPointerEvent, type RefObject, useRef, useState } from "react"

import type { Task } from "./data"
import { clamp, clock, DAY_END, DAY_START, SLOT, snap } from "./time"
import { focusTask, type Tide } from "./use-tide"

/** A task on its way to a place on the timeline, under a pointer or moved with buttons and keys. */
export interface Placement {
  readonly task: Task
  /** Where it would start if it were put down now, or null while it is over nothing. */
  readonly start: number | null
  /** Whether it is over the list of waiting tasks, which takes it off the timeline. */
  readonly home: boolean
  /** The task in the way, when it cannot be put down here. */
  readonly blocker: Task | undefined
  readonly by: "pointer" | "keys"
}

/** What lies under a point: a time in minutes, the waiting list, or nothing that takes a task. */
export type Spot = number | "home" | null

export interface PlacementOptions {
  readonly tide: Tide
  readonly locate: (x: number, y: number) => Spot
  /**
   * What happens on an occupied slot: `nearest` lands in the nearest free slot, `refuse` shows
   * what is in the way and does not land.
   */
  readonly onOccupied: "nearest" | "refuse"
  /** Scrolls while the pointer is held near its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** Called when the keyboard placement moves, so the vision can keep it in view. */
  readonly onReveal?: (start: number) => void
  /** Called when a pointer lifts a task, so the vision can bring the timeline up. */
  readonly onLift?: () => void
}

const THRESHOLD = 5
const HOLD_MS = 220
const EDGE = 44

/** Puts tasks on the timeline by dragging, or with the placement bar for the keyboard and touch. */
export const usePlacement = ({
  tide,
  locate,
  onOccupied,
  scroller,
  axis = "y",
  onReveal,
  onLift,
}: PlacementOptions) => {
  const [placement, setPlacement] = useState<Placement | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const point = useRef({ x: 0, y: 0 })
  const origin = useRef<string | null>(null)

  const moveGhost = () => {
    if (ghost.current)
      ghost.current.style.transform = `translate3d(${point.current.x}px, ${point.current.y}px, 0)`
  }

  const ghostRef = (element: HTMLElement | null) => {
    ghost.current = element
    moveGhost()
  }

  const resolve = (task: Task, wanted: number) => {
    const latest = DAY_END - task.minutes
    const start = clamp(snap(wanted), DAY_START, latest)
    const blocker = tide.overlap(task.id, start, task.minutes)
    if (!blocker || onOccupied === "refuse") return { start, blocker }
    return { start: tide.nearestFree(task.id, task.minutes, wanted), blocker: undefined }
  }

  const land = (task: Task, start: number) => {
    if (task.start !== start) tide.schedule(task.id, start)
  }

  const refuse = (task: Task, blocker: Task) =>
    tide.say(
      `“${task.title}” cannot go there: it would overlap “${blocker.title}”, ${clock(blocker.start ?? 0)} to ${clock((blocker.start ?? 0) + blocker.minutes)}.`,
    )

  /** The `onPointerDown` of whatever a task is dragged by. */
  const drag = (task: Task) => (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    if (event.target instanceof Element && event.target.closest("[data-no-drag]")) return
    const down = { x: event.clientX, y: event.clientY }
    const touch = event.pointerType === "touch"
    const { pointerId } = event
    let dragging = false
    let offset = 0
    let frame = 0
    let last: Placement = {
      task,
      start: null,
      home: false,
      blocker: undefined,
      by: "pointer",
    }
    point.current = down

    const look = () => {
      const spot = locate(point.current.x, point.current.y)
      const next: Placement =
        spot === null || spot === "home"
          ? {
              ...last,
              start: null,
              blocker: undefined,
              home: spot === "home" && task.start !== null,
            }
          : { ...last, home: false, ...resolve(task, spot - offset) }
      if (
        next.start !== last.start ||
        next.home !== last.home ||
        next.blocker?.id !== last.blocker?.id
      ) {
        last = next
        setPlacement(next)
      }
    }

    const scroll = () => {
      const element = scroller?.current
      if (element) {
        const box = element.getBoundingClientRect()
        const { x, y } = point.current
        const inside = x > box.left && x < box.right && y > box.top - EDGE && y < box.bottom + EDGE
        const [near, far, at] = axis === "x" ? [box.left, box.right, x] : [box.top, box.bottom, y]
        const pull = at < near + EDGE ? at - near - EDGE : at > far - EDGE ? at - far + EDGE : 0
        if (inside && pull !== 0) {
          element.scrollBy(axis === "x" ? { left: pull / 4 } : { top: pull / 4 })
          look()
        }
      }
      frame = requestAnimationFrame(scroll)
    }

    const begin = () => {
      dragging = true
      const spot = locate(down.x, down.y)
      offset = task.start !== null && typeof spot === "number" ? spot - task.start : 0
      setPlacement(last)
      onLift?.()
      look()
      frame = requestAnimationFrame(scroll)
    }

    const hold = touch ? setTimeout(begin, HOLD_MS) : undefined

    const end = () => {
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("touchmove", onTouchMove)
      window.removeEventListener("contextmenu", onContextMenu)
      if (dragging) setPlacement(null)
    }
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return
      point.current = { x: move.clientX, y: move.clientY }
      if (!dragging) {
        if (Math.hypot(move.clientX - down.x, move.clientY - down.y) < THRESHOLD) return
        if (touch) return end()
        begin()
      }
      moveGhost()
      look()
    }
    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return
      const dropped = dragging
      end()
      if (!dropped) return
      // The press that ends a drag is not a click on what lies under it.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, true), 0)
      if (last.home) tide.unschedule(task.id)
      else if (last.start !== null && last.blocker) refuse(task, last.blocker)
      else if (last.start !== null) land(task, last.start)
    }
    const onCancel = () => end()
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || !dragging) return
      key.stopPropagation()
      end()
    }
    const onTouchMove = (move: TouchEvent) => {
      if (dragging) move.preventDefault()
    }
    const onContextMenu = (menu: Event) => menu.preventDefault()

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey, true)
    if (touch) {
      window.addEventListener("touchmove", onTouchMove, { passive: false })
      window.addEventListener("contextmenu", onContextMenu)
    }
  }

  /** Starts moving a task with the placement bar. */
  const pickUp = (task: Task) => {
    const start = task.start ?? tide.nextFree(task.id, task.minutes)
    if (start === null) {
      tide.say(`There is no free time left today for “${task.title}”.`)
      return
    }
    origin.current = task.id
    setPlacement({ task, start, home: false, blocker: undefined, by: "keys" })
    onReveal?.(start)
  }

  /** Moves the task on the placement bar earlier or later, over occupied slots if it must. */
  const nudge = (direction: -1 | 1, step = SLOT) => {
    if (!placement || placement.start === null) return
    const { task } = placement
    const latest = DAY_END - task.minutes
    let start = clamp(placement.start + direction * step, DAY_START, latest)
    if (onOccupied === "nearest") {
      while (tide.overlap(task.id, start, task.minutes)) {
        start += direction * SLOT
        if (start < DAY_START || start > latest) return
      }
    }
    const blocker = tide.overlap(task.id, start, task.minutes)
    setPlacement({ ...placement, start, blocker })
    onReveal?.(start)
  }

  const putDown = () => {
    if (!placement || placement.start === null) return
    const { task, start, blocker } = placement
    if (blocker) {
      refuse(task, blocker)
      return
    }
    setPlacement(null)
    land(task, start)
    focusTask(task.id)
  }

  const cancel = () => {
    setPlacement(null)
    if (origin.current) focusTask(origin.current)
  }

  return {
    placement,
    /** The id of the task under the pointer, to fade the place it came from. */
    dragging: placement?.by === "pointer" ? placement.task.id : null,
    ghostRef,
    drag,
    pickUp,
    nudge,
    putDown,
    cancel,
  }
}

export type PlacementControls = ReturnType<typeof usePlacement>
