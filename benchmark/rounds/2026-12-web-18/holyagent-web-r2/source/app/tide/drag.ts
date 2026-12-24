"use client"

import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"

import type { Task } from "./data"
import { blockOf, prefersStill, useTide } from "./store"

export interface Point {
  readonly x: number
  readonly y: number
}

interface Surfaces {
  /** The minute of the day under a point, or null when the point is off the timeline. */
  readonly minuteAt: (point: Point) => number | null
  /** Whether a point is over the waiting tasks, where a scheduled task can be put back. */
  readonly overTray?: (point: Point) => boolean
  /** The box that scrolls along when the pointer nears its edge, and the way it scrolls. */
  readonly scroller?: () => HTMLElement | null
  readonly axis?: "x" | "y"
  /** Runs as a drag begins, to bring the timeline into view where it is not. */
  readonly onLift?: () => void
}

interface Drag {
  readonly task: Task
  /** The size and place of the element it was lifted from. */
  readonly from: DOMRect
  /** Where on that element the pointer took hold. */
  readonly hold: Point
}

const THRESHOLD = 5
const LONG_PRESS = 220
const EDGE = 48

/**
 * Lets a task be dragged with a mouse, a pen or a finger. The lifted copy follows the pointer
 * outside React, so a drag stays at the frame rate; the planner only hears of the slot under it.
 * A finger lifts a task after a short press, so a swipe still scrolls the list.
 */
export const useTaskDrag = (surfaces: Surfaces) => {
  const tide = useTide()
  const [drag, setDrag] = useState<Drag | null>(null)
  const layer = useRef<HTMLDivElement | null>(null)
  const point = useRef<Point>({ x: 0, y: 0 })
  const moved = useRef(false)
  const stop = useRef<(() => void) | null>(null)

  const follow = (hold: Point) => {
    const element = layer.current
    if (element !== null)
      element.style.transform = `translate(${point.current.x - hold.x}px, ${point.current.y - hold.y}px)`
  }

  // How far into the task the pointer holds it: a scheduled one keeps its grip, a waiting one is
  // taken near its start.
  const track = useEffectEvent((task: Task, grip: number) => {
    const minute = surfaces.minuteAt(point.current)
    tide.hover(task.id, minute === null ? null : minute - grip)
  })

  const finish = useEffectEvent((current: Drag, dropped: boolean) => {
    const box = layer.current?.getBoundingClientRect()
    const back = dropped && current.task.start !== null && surfaces.overTray?.(point.current)
    if (back) tide.unschedule(current.task.id)
    else if (dropped && tide.preview !== null) tide.drop(tide.preview)
    else tide.cancel()
    flushSync(() => setDrag(null))

    // Whether it landed or was let go, the task travels from the pointer to where it is now.
    const block = blockOf(current.task.id)
    // A list marked still shows its tasks elsewhere too, which is where the landing is drawn.
    if (box === undefined || !block || block.closest("[data-still]") || prefersStill()) return
    const target = block.getBoundingClientRect()
    const x = box.x + box.width / 2 - (target.x + target.width / 2)
    const y = box.y + box.height / 2 - (target.y + target.height / 2)
    block.animate([{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }], tide.landing)
  })

  const lift = useEffectEvent((task: Task, element: HTMLElement, start: Point) => {
    const from = element.getBoundingClientRect()
    const under = surfaces.minuteAt(start)
    const grip =
      task.start !== null && under !== null
        ? Math.max(0, Math.min(task.minutes, under - task.start))
        : Math.min(10, task.minutes / 2)
    const current: Drag = { task, from, hold: { x: start.x - from.x, y: start.y - from.y } }
    tide.cancel()
    surfaces.onLift?.()
    flushSync(() => setDrag(current))
    // The lifted copy can be smaller than what it was lifted from, and stays under the pointer.
    const copy = layer.current?.getBoundingClientRect()
    const hold =
      copy === undefined
        ? current.hold
        : {
            x: Math.min(current.hold.x, copy.width * 0.8),
            y: Math.min(current.hold.y, copy.height * 0.7),
          }
    follow(hold)
    document.documentElement.dataset["dragging"] = ""

    let frame = 0
    const step = () => {
      const scroller = surfaces.scroller?.()
      if (scroller) {
        const box =
          scroller === document.scrollingElement
            ? new DOMRect(0, 0, innerWidth, innerHeight)
            : scroller.getBoundingClientRect()
        const flat = surfaces.axis === "x"
        const at = flat ? point.current.x - box.x : point.current.y - box.y
        const size = flat ? box.width : box.height
        const across = flat ? point.current.y - box.y : point.current.x - box.x
        const inside = across > -40 && across < (flat ? box.height : box.width) + 40
        const pull =
          at < EDGE
            ? Math.max(-1, (at - EDGE) / EDGE)
            : Math.min(1, Math.max(0, at - size + EDGE) / EDGE)
        if (inside && pull !== 0) {
          scroller.scrollBy({ [flat ? "left" : "top"]: pull * 12, behavior: "instant" })
          track(task, grip)
        }
      }
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)

    return {
      move: () => {
        follow(hold)
        track(task, grip)
      },
      end: (dropped: boolean) => {
        cancelAnimationFrame(frame)
        delete document.documentElement.dataset["dragging"]
        finish(current, dropped)
      },
    }
  })

  const press = (event: ReactPointerEvent<Element>, task: Task) => {
    if (event.button !== 0 || !event.isPrimary) return
    const element = event.currentTarget.closest<HTMLElement>("[data-block]")
    const source = element ?? (event.currentTarget as HTMLElement)
    const start = { x: event.clientX, y: event.clientY }
    const touch = event.pointerType === "touch"
    point.current = start
    moved.current = false
    let active: ReturnType<typeof lift> | null = null
    let timer = 0

    const begin = () => {
      moved.current = true
      active = lift(task, source, start)
    }
    const over = (dropped: boolean) => {
      clearTimeout(timer)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("touchmove", hold)
      stop.current = null
      active?.end(dropped)
      active = null
      // Only the click of this very release is swallowed, never a later one.
      setTimeout(() => {
        moved.current = false
      })
    }
    const move = (next: PointerEvent) => {
      point.current = { x: next.clientX, y: next.clientY }
      if (active !== null) return active.move()
      if (Math.hypot(next.clientX - start.x, next.clientY - start.y) < THRESHOLD) return
      if (touch) over(false)
      else begin()
    }
    const up = () => over(true)
    const cancel = () => over(false)
    const key = (next: KeyboardEvent) => {
      if (next.key !== "Escape" || active === null) return
      next.preventDefault()
      next.stopPropagation()
      over(false)
    }
    const hold = (next: TouchEvent) => {
      if (active !== null) next.preventDefault()
    }
    if (touch) timer = window.setTimeout(begin, LONG_PRESS)
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key, true)
    window.addEventListener("touchmove", hold, { passive: false })
    stop.current = cancel
  }

  useEffect(() => () => stop.current?.(), [])

  /** The props of whatever a task is lifted by. */
  const grab = (task: Task) => ({
    onPointerDown: (event: ReactPointerEvent<Element>) => press(event, task),
    // The click that ends a drag is no click on the task.
    onClickCapture: (event: ReactMouseEvent<Element>) => {
      if (!moved.current) return
      moved.current = false
      event.preventDefault()
      event.stopPropagation()
    },
  })

  return { drag, layer, grab }
}
