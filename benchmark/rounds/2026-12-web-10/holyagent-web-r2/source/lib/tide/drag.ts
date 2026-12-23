"use client"

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react"

import type { Task } from "./data"
import type { Planner } from "./planner"
import { whyNot } from "./planner"
import { snapStart } from "./time"

/** What is under the pointer: a minute of the day, the place tasks wait, or nothing. */
export type DropTarget = { readonly minute: number } | "waiting" | null

export interface Grab {
  readonly task: Task
  /** Where inside the dragged element the pointer took hold, in pixels. */
  readonly x: number
  readonly y: number
  /** Whether it was taken from the timeline rather than from the waiting tasks. */
  readonly fromDay: boolean
}

export interface DragState {
  readonly task: Task
  readonly start: number | null
  readonly overWaiting: boolean
  /** Why the task cannot land here, or null when it can. */
  readonly reason: string | null
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

interface DragOptions {
  readonly planner: Planner
  readonly locate: (x: number, y: number, grab: Grab) => DropTarget
  /** The element that scrolls when the pointer nears its edge; the window when it gives null. */
  readonly scroller?: () => HTMLElement | null
  readonly axis?: "x" | "y"
  /** How a dropped task travels from the pointer into its place. */
  readonly landing?: KeyframeAnimationOptions
  readonly onDragStart?: (task: Task) => void
}

const THRESHOLD = 5
const EDGE = 56

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Moves the element of a task that just landed from where it was let go to where it now is. */
const land = (id: string, from: { x: number; y: number }, landing: KeyframeAnimationOptions) => {
  if (prefersReducedMotion()) return
  requestAnimationFrame(() => {
    const element = document.querySelector<HTMLElement>(`[data-day-task="${CSS.escape(id)}"]`)
    if (element === null) return
    const box = element.getBoundingClientRect()
    element.animate(
      [
        { transform: `translate(${from.x - box.left}px, ${from.y - box.top}px)` },
        { transform: "none" },
      ],
      landing,
    )
  })
}

const autoScroll = (
  element: HTMLElement | null,
  axis: "x" | "y",
  point: { x: number; y: number },
) => {
  const box = element?.getBoundingClientRect()
  const low = axis === "x" ? (box?.left ?? 0) : Math.max(0, box?.top ?? 0)
  const high =
    axis === "x"
      ? (box?.right ?? window.innerWidth)
      : Math.min(window.innerHeight, box?.bottom ?? window.innerHeight)
  const across = axis === "x" ? point.y : point.x
  if (box !== undefined) {
    const [from, to] = axis === "x" ? [box.top, box.bottom] : [box.left, box.right]
    if (across < from || across > to) return false
  }
  const at = point[axis]
  const speed = at < low + EDGE ? at - low - EDGE : at > high - EDGE ? at - high + EDGE : 0
  if (speed === 0) return false
  const step = Math.max(-EDGE, Math.min(EDGE, speed)) / 5
  const options: ScrollToOptions = {
    behavior: "instant",
    ...(axis === "x" ? { left: step } : { top: step }),
  }
  if (element === null) window.scrollBy(options)
  else element.scrollBy(options)
  return true
}

/**
 * Drags tasks with a pointer. A mouse or a pen drags the whole element; a finger drags its grip
 * (`data-grip`), so a swipe still scrolls. Nothing re-renders while the pointer moves within one
 * slot: the ghost follows through its style.
 */
export const useTaskDrag = ({
  planner,
  locate,
  scroller = () => null,
  axis = "y",
  landing = { duration: 180, easing: "ease-out" },
  onDragStart,
}: DragOptions) => {
  const [drag, setDrag] = useState<DragState | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)

  const begin = (event: ReactPointerEvent<Element>, task: Task, fromDay: boolean) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return
    if (event.pointerType === "touch" && event.target.closest("[data-grip]") === null) return
    const source = event.currentTarget
    const box = source.getBoundingClientRect()
    const { pointerId } = event
    const origin = { x: event.clientX, y: event.clientY }
    const grab: Grab = { task, x: origin.x - box.left, y: origin.y - box.top, fromDay }
    let point = origin
    let live = false
    let frame = 0
    let current: DragState | null = null

    const update = () => {
      const target = locate(point.x, point.y, grab)
      const start =
        target === null || target === "waiting" ? null : snapStart(target.minute, task.minutes)
      const overWaiting = target === "waiting"
      if (ghostRef.current !== null)
        ghostRef.current.style.transform = `translate(${point.x - grab.x}px, ${point.y - grab.y}px)`
      if (current !== null && current.start === start && current.overWaiting === overWaiting) return
      current = {
        task,
        start,
        overWaiting,
        reason: start === null ? null : whyNot(planner.state.tasks, task.id, start, task.minutes),
        x: point.x - grab.x,
        y: point.y - grab.y,
        width: box.width,
        height: box.height,
      }
      setDrag(current)
    }
    const loop = () => {
      // A timeline that scrolls sideways may itself be scrolled out of the page's view.
      const moved = autoScroll(scroller(), axis, point)
      if ((axis === "x" && autoScroll(null, "y", point)) || moved) update()
      frame = requestAnimationFrame(loop)
    }
    const end = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", end)
      window.removeEventListener("keydown", escape, true)
      document.documentElement.removeAttribute("data-dragging")
      setDrag(null)
    }
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointerId) return
      point = { x: moved.clientX, y: moved.clientY }
      if (!live) {
        if (Math.hypot(point.x - origin.x, point.y - origin.y) < THRESHOLD) return
        live = true
        document.documentElement.setAttribute("data-dragging", "")
        planner.dispatch({ type: "cancelPlacing" })
        onDragStart?.(task)
        frame = requestAnimationFrame(loop)
      }
      update()
    }
    const up = (released: PointerEvent) => {
      if (released.pointerId !== pointerId) return
      const dropped = current
      end()
      if (!live) return
      // The click that follows a drag would select or press what lies under the pointer.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
      if (dropped === null) return
      if (dropped.start !== null) {
        planner.dispatch({ type: "schedule", id: task.id, start: dropped.start })
        if (dropped.reason === null)
          land(task.id, { x: point.x - grab.x, y: point.y - grab.y }, landing)
      } else if (dropped.overWaiting && fromDay)
        planner.dispatch({ type: "unschedule", id: task.id })
    }
    const escape = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || !live) return
      key.stopPropagation()
      end()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", end)
    window.addEventListener("keydown", escape, true)
  }

  /** Placed on an element that can be dragged. */
  const source = (task: Task, fromDay: boolean) => ({
    onPointerDown: (event: ReactPointerEvent<Element>) => begin(event, task, fromDay),
  })

  return { drag, ghostRef, source }
}

/** Keeps the slot a task is being placed at in view while the keyboard moves it. */
export const useRevealPlacing = (planner: Planner) => {
  const start = planner.state.placing?.start
  useEffect(() => {
    if (start === undefined) return
    document
      .querySelector("[data-preview]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
  }, [start])
}

/** The slot to outline on a timeline:where a dragged or a keyboard-placed task would land. */
export const previewOf = (planner: Planner, drag: DragState | null) => {
  if (drag !== null)
    return drag.start === null ? null : { task: drag.task, start: drag.start, reason: drag.reason }
  const { placing, tasks } = planner.state
  const task = planner.placingTask
  return placing === null || task === null
    ? null
    : { task, start: placing.start, reason: whyNot(tasks, task.id, placing.start, task.minutes) }
}
