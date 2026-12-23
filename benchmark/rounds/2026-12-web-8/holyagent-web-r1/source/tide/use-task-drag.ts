"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import type { Planner, Task } from "./planner"
import { snap } from "./time"

interface Options {
  readonly planner: Planner
  /** The minute of the day at a point of the screen, or null where there is no timeline. */
  readonly locate: (x: number, y: number) => number | null
  /** The list of waiting tasks: a scheduled task dropped on it is no longer scheduled. */
  readonly home: RefObject<HTMLElement | null>
  /** What scrolls while a task is held near its edge, beside the page itself. */
  readonly scroller?: RefObject<HTMLElement | null>
  /** Called as soon as a drag starts, for a view that has to bring the timeline up first. */
  readonly onLift?: () => void
}

/** How far a pointer moves before a press becomes a drag. */
const THRESHOLD = 5
/** How near to an edge a held task scrolls what is behind it, and how fast at most. */
const EDGE = 56
const SPEED = 14

const inside = (element: HTMLElement | null | undefined, x: number, y: number) => {
  const rect = element?.getBoundingClientRect()
  return (
    rect !== undefined &&
    rect.width > 0 &&
    x >= rect.left &&
    x <= rect.right &&
    y >= rect.top &&
    y <= rect.bottom
  )
}

/** How much to scroll for a pointer at `at` between `from` and `to`: nothing except near an edge. */
const pull = (at: number, from: number, to: number) => {
  if (at < from + EDGE) return -SPEED * Math.min(1, (from + EDGE - at) / EDGE)
  if (at > to - EDGE) return SPEED * Math.min(1, (at - to + EDGE) / EDGE)
  return 0
}

/**
 * Dragging a task with a pointer. The ghost follows the pointer without a render, and the planner
 * hears only about a new quarter hour, so a drag stays smooth however much a vision draws.
 */
export function useTaskDrag({ planner, locate, home, scroller, onLift }: Options) {
  const [held, setHeld] = useState<{ readonly task: Task; readonly overHome: boolean } | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const point = useRef({ x: 0, y: 0 })
  const session = useRef<AbortController | null>(null)

  useEffect(() => () => session.current?.abort(), [])

  const paint = () => {
    const { x, y } = point.current
    if (ghost.current !== null) ghost.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
  }

  const grab = (event: ReactPointerEvent, task: Task) => {
    const handle = event.currentTarget
    if (event.button !== 0 || !event.isPrimary) return
    // A finger on the body of a task scrolls the page; only a grip starts a drag.
    if (event.pointerType !== "mouse" && !handle.hasAttribute("data-grip")) return
    session.current?.abort()
    const control = new AbortController()
    session.current = control
    const { signal } = control
    const { pointerId, clientX, clientY } = event
    const under = task.start === null ? null : locate(clientX, clientY)
    const offset = under === null || task.start === null ? 0 : under - task.start
    let lifted = false
    let start: number | null = null
    let overHome = false

    const track = () => {
      const { x, y } = point.current
      const nowHome = inside(home.current, x, y)
      if (nowHome !== overHome) {
        overHome = nowHome
        setHeld({ task, overHome })
      }
      const minute = overHome ? null : locate(x, y)
      const next = minute === null ? null : snap(minute - offset, task.minutes)
      if (next === start) return
      start = next
      planner.setPreview(next === null ? null : { id: task.id, start: next, via: "pointer" })
    }
    const scroll = () => {
      if (signal.aborted) return
      const { x, y } = point.current
      const box = scroller?.current
      if (box != null && inside(box, x, y)) {
        const rect = box.getBoundingClientRect()
        if (box.scrollHeight > box.clientHeight) box.scrollTop += pull(y, rect.top, rect.bottom)
        if (box.scrollWidth > box.clientWidth) box.scrollLeft += pull(x, rect.left, rect.right)
      }
      const page = document.scrollingElement
      if (page !== null && page.scrollHeight > page.clientHeight)
        page.scrollTop += pull(y, 0, window.innerHeight)
      track()
      requestAnimationFrame(scroll)
    }
    const end = () => {
      control.abort()
      delete document.documentElement.dataset["dragging"]
      setHeld(null)
    }

    signal.addEventListener("abort", () => delete document.documentElement.dataset["dragging"])
    window.addEventListener(
      "pointermove",
      (move) => {
        if (move.pointerId !== pointerId) return
        point.current = { x: move.clientX, y: move.clientY }
        if (!lifted) {
          if (Math.hypot(move.clientX - clientX, move.clientY - clientY) < THRESHOLD) return
          lifted = true
          document.documentElement.dataset["dragging"] = ""
          // Held by the page, not by the task, which may leave the screen when the view changes.
          document.documentElement.setPointerCapture(pointerId)
          onLift?.()
          setHeld({ task, overHome })
          requestAnimationFrame(scroll)
        }
        paint()
      },
      { signal },
    )
    window.addEventListener(
      "pointerup",
      (up) => {
        if (up.pointerId !== pointerId) return
        if (lifted) {
          point.current = { x: up.clientX, y: up.clientY }
          track()
          if (overHome && task.start !== null) planner.unschedule(task.id)
          else if (start !== null) planner.place(task.id, start)
        }
        end()
      },
      { signal },
    )
    const giveUp = () => {
      planner.setPreview(null)
      end()
    }
    window.addEventListener("pointercancel", giveUp, { signal })
    window.addEventListener(
      "keydown",
      (key) => {
        if (key.key !== "Escape" || !lifted) return
        key.preventDefault()
        giveUp()
      },
      { signal, capture: true },
    )
  }

  return {
    /** The task in the hand, or undefined. */
    task: held?.task,
    /** Whether the held task would go back to the waiting ones. */
    overHome: held?.overHome === true && held.task.start !== null,
    /** The `onPointerDown` of a task or of its grip (`data-grip`). */
    grab,
    /** The ref of what is drawn at the pointer, fixed at the top left of the window. */
    ghost: (element: HTMLElement | null) => {
      ghost.current = element
      paint()
    },
  }
}
