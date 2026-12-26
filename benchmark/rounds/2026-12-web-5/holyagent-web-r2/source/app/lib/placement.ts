"use client"

import { type PointerEvent as ReactPointerEvent, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { DAY_END, DAY_START, SLOT, type Task } from "./data"
import { focusTask, type Settle, settleTask, taskRect } from "./motion"
import { conflictAt, nearestFree, nextFree, type Planner } from "./planner"

export interface Point {
  readonly x: number
  readonly y: number
}

/** A task that is being moved, and where it would land if it were let go now. */
export interface Target {
  readonly id: string
  readonly via: "pointer" | "keys"
  /** The start it would take, or null while it is not over the day. */
  readonly start: number | null
  /** Whether it is over the waiting tasks, where letting go takes it off the day. */
  readonly tray: boolean
  /** The task in the way at `start`. */
  readonly blocked: Task | undefined
}

/** Where the floating copy of a dragged task starts, and how large it is. */
export interface Lift extends Point {
  readonly width: number
  readonly height: number
  /** Where the pointer took hold of it. */
  readonly grip: Point
}

interface Options {
  readonly planner: Planner
  /**
   * What a place that is taken does: `nearest` slides the task to the free place next to it, if
   * there is one close by, and `strict` refuses it.
   */
  readonly fit: "nearest" | "strict"
  /** How a task moves to its new place, or null when a vision draws that itself. */
  readonly settle: Settle | null
  /** The minute of the day under a point, or the waiting tasks, or neither. */
  readonly locate: (point: Point) => number | "tray" | null
  /** Whether the pointer holds a waiting task at its start, or in its middle. */
  readonly hold?: "start" | "middle"
  /** The element that scrolls the day while a task is held near its edge. */
  readonly scroller: () => { readonly element: Element; readonly axis: "x" | "y" } | null
  /** Told when a task is picked up, so a narrow layout can bring the day into view. */
  readonly onLift?: () => void
}

const EDGE = 56
const HOLD_MS = 280
/** How far, in minutes, a task slides to a free place before the place counts as taken. */
const REACH = 45

const snap = (minutes: number, duration: number) =>
  Math.max(DAY_START, Math.min(DAY_END - duration, Math.round(minutes / SLOT) * SLOT))

/** Speed in px per frame of the scroll a pointer at `position` asks for between two edges. */
const edgeSpeed = (position: number, low: number, high: number) =>
  position < low + EDGE
    ? -Math.min(14, (low + EDGE - position) / 4)
    : position > high - EDGE
      ? Math.min(14, (position - high + EDGE) / 4)
      : 0

/**
 * Moves tasks onto, along and off the day, by pointer (after a hold, for a finger) or by keyboard
 * and buttons, with the same preview for all of them.
 */
export const usePlacement = ({
  planner,
  fit,
  settle,
  locate,
  hold = "start",
  scroller,
  onLift,
}: Options) => {
  const [target, setTarget] = useState<Target | null>(null)
  const [lift, setLift] = useState<Lift | null>(null)
  const ghost = useRef<HTMLDivElement>(null)

  const aim = (task: Task, minutes: number, via: Target["via"]): Target => {
    const wanted = snap(minutes, task.duration)
    const free =
      fit === "nearest" ? nearestFree(planner.tasks, task.id, task.duration, wanted) : null
    const start = free !== null && Math.abs(free - wanted) <= REACH ? free : wanted
    return {
      id: task.id,
      via,
      start,
      tray: false,
      blocked: conflictAt(planner.tasks, task.id, start, task.duration),
    }
  }

  /** Lets the task go where `end` says, and moves it there from `from`. */
  const release = (end: Target | null, id: string, from: DOMRect | undefined) => {
    flushSync(() => {
      setTarget(null)
      setLift(null)
      if (end?.tray === true) planner.shelve(id)
      else if (typeof end?.start === "number") planner.place(id, end.start)
    })
    if (settle !== null) settleTask(id, from, settle)
  }

  const grab = (event: ReactPointerEvent<Element>, task: Task) => {
    if (event.button !== 0 || (event.target as Element).closest("[data-nodrag]") !== null) return
    const element = event.currentTarget
    const origin = { x: event.clientX, y: event.clientY }
    const touch = event.pointerType === "touch"
    const { pointerId } = event
    const box = element.getBoundingClientRect()
    const under = locate(origin)
    const offset =
      task.start !== null && typeof under === "number"
        ? Math.max(0, Math.min(task.duration, under - task.start))
        : hold === "middle"
          ? task.duration / 2
          : 0
    let point: Point = origin
    let current: Target | null = null
    let frame = 0
    let held = false

    const update = () => {
      const place = locate(point)
      const next: Target =
        typeof place === "number"
          ? aim(task, place - offset, "pointer")
          : { id: task.id, via: "pointer", start: null, tray: place === "tray", blocked: undefined }
      if (current?.start === next.start && current.tray === next.tray) return
      current = next
      setTarget(next)
    }
    const move = () => {
      if (ghost.current !== null)
        ghost.current.style.transform = `translate(${box.left + point.x - origin.x}px, ${box.top + point.y - origin.y}px)`
      update()
    }
    const scroll = () => {
      frame = requestAnimationFrame(scroll)
      const area = scroller()
      if (area === null) return
      const page = area.element === document.scrollingElement
      const rect = page
        ? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
        : area.element.getBoundingClientRect()
      const inside =
        page ||
        (area.axis === "x"
          ? point.y > rect.top && point.y < rect.bottom
          : point.x > rect.left && point.x < rect.right)
      const speed = !inside
        ? 0
        : area.axis === "x"
          ? edgeSpeed(point.x, rect.left, rect.right)
          : edgeSpeed(point.y, rect.top, rect.bottom)
      if (speed === 0) return
      area.element.scrollBy(area.axis === "x" ? { left: speed } : { top: speed })
      update()
    }
    const begin = () => {
      held = true
      document.documentElement.dataset["dragging"] = ""
      setLift({ x: box.left, y: box.top, width: box.width, height: box.height, grip: origin })
      onLift?.()
      move()
      frame = requestAnimationFrame(scroll)
    }
    const timer = touch ? setTimeout(begin, HOLD_MS) : undefined

    const stop = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("touchmove", onTouch)
      window.removeEventListener("contextmenu", onMenu)
      window.removeEventListener("keydown", onKey, true)
    }
    const onMove = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      point = { x: next.clientX, y: next.clientY }
      const distance = Math.hypot(point.x - origin.x, point.y - origin.y)
      if (held) move()
      else if (touch) {
        if (distance > 8) stop()
      } else if (distance > 4) begin()
    }
    const onUp = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      stop()
      if (!held) return
      // The press that ends a drag is no click on what was dragged.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
      release(current, task.id, ghost.current?.getBoundingClientRect())
    }
    const onCancel = () => {
      stop()
      if (held) release(null, task.id, ghost.current?.getBoundingClientRect())
    }
    const onTouch = (next: TouchEvent) => {
      if (held && next.cancelable) next.preventDefault()
    }
    const onMenu = (next: Event) => {
      if (touch) next.preventDefault()
    }
    const onKey = (next: KeyboardEvent) => {
      if (next.key !== "Escape" || !held) return
      next.preventDefault()
      next.stopPropagation()
      onCancel()
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("touchmove", onTouch, { passive: false })
    window.addEventListener("contextmenu", onMenu)
    window.addEventListener("keydown", onKey, true)
  }

  const showPreview = () =>
    document
      .querySelector("[data-preview]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })

  /** Picks a task up without a pointer: the placing bar then moves and drops it. */
  const pickUp = (task: Task) => {
    const wanted = task.start ?? Math.ceil(planner.now / 60 / SLOT) * SLOT
    const start = nextFree(planner.tasks, task.id, task.duration, wanted)
    if (start === null) {
      planner.say(`The day has no gap long enough for “${task.title}”.`)
      return
    }
    flushSync(() => {
      setTarget(aim(task, start, "keys"))
      onLift?.()
    })
    showPreview()
  }

  /** Moves the picked-up task one step earlier (-1) or later (1), past what is in the way. */
  const nudge = (direction: -1 | 1) => {
    const task = planner.find(target?.id ?? null)
    if (task === undefined || target === null || target.start === null) return
    let start = target.start + direction * SLOT
    if (fit === "nearest")
      while (conflictAt(planner.tasks, task.id, start, task.duration) !== undefined)
        start += direction * SLOT
    if (start < DAY_START || start + task.duration > DAY_END) return
    flushSync(() => setTarget(aim(task, start, "keys")))
    showPreview()
  }

  /** Puts the picked-up task down where the preview is; a taken place keeps it in the hand. */
  const drop = () => {
    if (target === null || target.blocked !== undefined) return
    const { id } = target
    release(target, id, taskRect(id))
    focusTask(id)
  }

  const cancel = () => {
    if (target === null) return
    const { id } = target
    flushSync(() => setTarget(null))
    focusTask(id)
  }

  /** Takes a task off the day, and moves it back among the waiting ones. */
  const shelve = (id: string) => {
    const from = taskRect(id)
    flushSync(() => planner.shelve(id))
    if (settle !== null) settleTask(id, from, settle)
    focusTask(id)
  }

  return { target, lift, ghost, grab, pickUp, nudge, drop, cancel, shelve }
}

export type Placement = ReturnType<typeof usePlacement>
