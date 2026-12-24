import { type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useRef } from "react"
import { useState } from "react"

import type { Task } from "./content"

/** Where a carried task is: over the day, over the waiting tasks, or over neither. */
export type Zone = "day" | "shelf" | null

export interface Drag {
  readonly id: string
  readonly zone: Zone
  /** Where the task would land, or null when it would not. */
  readonly start: number | null
  /** The task in the way, when the vision refuses an overlap. */
  readonly blocker: Task | null
}

export interface DragOptions {
  /** The minute of the day under a point of the screen, or null away from the day. */
  readonly minuteAt: (x: number, y: number) => number | null
  /** Where the task would land when it is held over `minute`. */
  readonly landing: (id: string, minute: number) => Pick<Drag, "start" | "blocker">
  /** How far into the task the hand holds it, in minutes, when it was lifted at `minute`. */
  readonly grip: (id: string, minute: number | null) => number
  readonly onLift?: ((id: string) => void) | undefined
  readonly onDrop: (drag: Drag, ghost: DOMRect | null) => void
  /** The element that scrolls under a task held near its edge. */
  readonly scroller?: RefObject<HTMLElement | null> | undefined
}

const LIFT_DISTANCE = 5
const LIFT_DELAY = 260
const EDGE = 48

/**
 * Dragging a task with a pointer. A mouse lifts it by moving; a finger lifts it by resting on it, so
 * a swipe still scrolls. The caller draws the ghost, which follows the pointer through the custom
 * properties `--x` and `--y` without rendering again.
 */
export const useDrag = (options: DragOptions) => {
  const [drag, setDrag] = useState<Drag | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const point = useRef({ x: 0, y: 0, gx: 0, gy: 0, width: 0, height: 0 })
  const lifted = useRef(false)

  // A finger that has lifted a task must not scroll the page. The listener has to exist before the
  // touch begins, or the browser has already taken the gesture.
  useEffect(() => {
    const hold = (event: TouchEvent) => {
      if (lifted.current) event.preventDefault()
    }
    document.addEventListener("touchmove", hold, { passive: false })
    return () => document.removeEventListener("touchmove", hold)
  }, [])

  const follow = () => {
    const { style } = ghost.current ?? {}
    if (style === undefined) return
    const { x, y, gx, gy, width, height } = point.current
    style.setProperty("--x", `${x}px`)
    style.setProperty("--y", `${y}px`)
    style.setProperty("--gx", `${gx}px`)
    style.setProperty("--gy", `${gy}px`)
    style.setProperty("--w", `${width}px`)
    style.setProperty("--h", `${height}px`)
  }

  const ghostRef = (element: HTMLElement | null) => {
    ghost.current = element
    follow()
  }

  const grab = (id: string, down: ReactPointerEvent<HTMLElement>) => {
    if (down.button !== 0 || !down.isPrimary) return
    if ((down.target as Element).closest("[data-no-drag]")) return
    const rect = down.currentTarget.getBoundingClientRect()
    const touch = down.pointerType !== "mouse"
    const origin = { x: down.clientX, y: down.clientY }
    const grip = options.grip(id, options.minuteAt(origin.x, origin.y))
    const scroller = options.scroller?.current ?? null
    const events = new AbortController()
    let current: Drag = { id, zone: null, start: null, blocker: null }
    let frame = 0
    let delay: ReturnType<typeof setTimeout> | undefined

    const measure = () => {
      const { x, y } = point.current
      const minute = options.minuteAt(x, y)
      const under = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")
      const zone: Zone =
        minute !== null ? "day" : under?.dataset["drop"] === "shelf" ? "shelf" : null
      const landing =
        minute === null ? { start: null, blocker: null } : options.landing(id, minute - grip)
      if (
        zone === current.zone &&
        landing.start === current.start &&
        landing.blocker === current.blocker
      )
        return
      current = { id, zone, ...landing }
      setDrag(current)
    }

    const scrollAtEdge = () => {
      frame = requestAnimationFrame(scrollAtEdge)
      if (scroller === null) return
      const box = scroller.getBoundingClientRect()
      const { x, y } = point.current
      if (x < box.left || x > box.right || y < box.top - EDGE || y > box.bottom + EDGE) return
      const push = (low: number, high: number, value: number) =>
        value < low + EDGE
          ? -Math.min(1, (low + EDGE - value) / EDGE)
          : value > high - EDGE
            ? Math.min(1, (value - high + EDGE) / EDGE)
            : 0
      const before = scroller.scrollTop + scroller.scrollLeft
      if (scroller.scrollHeight > scroller.clientHeight + 1)
        scroller.scrollTop += push(box.top, box.bottom, y) * 12
      if (scroller.scrollWidth > scroller.clientWidth + 1)
        scroller.scrollLeft += push(box.left, box.right, x) * 12
      if (scroller.scrollTop + scroller.scrollLeft !== before) measure()
    }

    const lift = () => {
      lifted.current = true
      document.documentElement.dataset["carrying"] = ""
      window.getSelection()?.removeAllRanges()
      point.current = {
        ...point.current,
        gx: origin.x - rect.left,
        gy: origin.y - rect.top,
        width: rect.width,
        height: rect.height,
      }
      setDrag(current)
      options.onLift?.(id)
      measure()
      frame = requestAnimationFrame(scrollAtEdge)
    }

    const finish = (drop: boolean) => {
      clearTimeout(delay)
      cancelAnimationFrame(frame)
      events.abort()
      if (!lifted.current) return
      lifted.current = false
      delete document.documentElement.dataset["carrying"]
      const box = ghost.current?.getBoundingClientRect() ?? null
      // The click that ends a drag is not a press of what it ends on.
      const swallow = new AbortController()
      window.addEventListener(
        "click",
        (event) => {
          event.stopPropagation()
          event.preventDefault()
        },
        { capture: true, signal: swallow.signal },
      )
      setTimeout(() => swallow.abort(), 0)
      setDrag(null)
      options.onDrop(drop ? current : { id, zone: null, start: null, blocker: null }, box)
    }

    point.current = { ...point.current, ...origin }
    if (touch) delay = setTimeout(lift, LIFT_DELAY)
    const { signal } = events
    window.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerId !== down.pointerId) return
        const distance = Math.hypot(event.clientX - origin.x, event.clientY - origin.y)
        if (!lifted.current && distance < LIFT_DISTANCE) return
        point.current = { ...point.current, x: event.clientX, y: event.clientY }
        if (!lifted.current) {
          if (touch) {
            finish(false)
            return
          }
          lift()
        }
        follow()
        measure()
      },
      { signal },
    )
    window.addEventListener("pointerup", () => finish(true), { signal })
    window.addEventListener("pointercancel", () => finish(false), { signal })
    window.addEventListener("blur", () => finish(false), { signal })
    window.addEventListener(
      "contextmenu",
      (event) => {
        if (!touch) return
        event.preventDefault()
        event.stopPropagation()
      },
      { signal, capture: true },
    )
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return
        event.preventDefault()
        event.stopPropagation()
        finish(false)
      },
      { signal, capture: true },
    )
  }

  return { drag, ghostRef, grab }
}
