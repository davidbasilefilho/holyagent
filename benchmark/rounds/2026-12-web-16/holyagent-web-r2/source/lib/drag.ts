import { type PointerEvent as ReactPointerEvent, type RefObject, useRef, useState } from "react"

import type { Task } from "./example-data"
import { calm, leaveAt } from "./motion"
import { conflictAt, type Planner } from "./planner"
import { clamp, DAY_END, DAY_START, snap } from "./time"

interface Point {
  readonly x: number
  readonly y: number
}

/** A task in the hand: where it would land, and what stands in its way there. */
export interface Lift {
  readonly task: Task
  /** The start it would take, or null when it is not over the day. */
  readonly start: number | null
  /** The task it would overlap there. */
  readonly blocked: Task | null
  /** Whether it is over the waiting tasks, where letting go takes it off the day. */
  readonly home: boolean
}

interface DragOptions {
  readonly planner: Planner
  /**
   * The minute of the day under the task in the hand, unrounded, or null when it is not over the
   * day. `edge` is the top left corner of the ghost.
   */
  readonly minuteAt: (at: { readonly pointer: Point; readonly edge: Point }) => number | null
  /** Whether `minuteAt` gives the middle of the task instead of its start. */
  readonly center?: boolean
  /** What scrolls when the pointer nears its edge, and in which direction. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** Called as a task is lifted, for example to show the day on a narrow screen. */
  readonly onLift?: () => void
}

const THRESHOLD = 5
const EDGE = 44
const SPEED = 9

const inside = (box: DOMRect, { x, y }: Point) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

/** The waiting area under a point, if it is visible there. */
const overHome = (point: Point) =>
  [...document.querySelectorAll<HTMLElement>("[data-home]")].some(
    (area) => area.checkVisibility() && inside(area.getBoundingClientRect(), point),
  )

/**
 * Dragging with a pointer. `grab` goes on the `onPointerDown` of whatever can be lifted; with a
 * finger only its `[data-grip]` part lifts it, so the rest still scrolls. The ghost follows the
 * pointer without rendering, and React hears of a change only when the landing place changes.
 */
export const useDrag = ({
  planner,
  minuteAt,
  center = false,
  scroller,
  axis = "y",
  onLift,
}: DragOptions) => {
  const [lift, setLift] = useState<Lift | null>(null)
  const ghost = useRef<HTMLDivElement | null>(null)
  const place = useRef<Point>({ x: 0, y: 0 })

  const show = (element: HTMLDivElement | null) => {
    ghost.current = element
    if (element !== null)
      element.style.transform = `translate3d(${place.current.x}px, ${place.current.y}px, 0)`
  }

  const grab = (task: Task) => (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
    const target = event.target as Element
    if (event.button !== 0 || !event.isPrimary || target.closest("[data-nodrag]") !== null) return
    if (event.pointerType === "touch" && target.closest("[data-grip]") === null) return
    const source = event.currentTarget
    const origin = source.getBoundingClientRect()
    const down = { x: event.clientX, y: event.clientY }
    const pointerId = event.pointerId
    let pointer = down
    let lifted = false
    let frame = 0
    let landing: Lift = { task, start: null, blocked: null, home: false }

    const aim = () => {
      const box = ghost.current
      const width = box?.offsetWidth ?? origin.width
      const height = box?.offsetHeight ?? origin.height
      const edge = {
        x: pointer.x - Math.min(down.x - origin.x, width - 10),
        y: pointer.y - Math.min(down.y - origin.y, height - 8),
      }
      place.current = edge
      if (box !== null) box.style.transform = `translate3d(${edge.x}px, ${edge.y}px, 0)`
      const home = overHome(pointer)
      const raw = home ? null : minuteAt({ pointer, edge })
      const first = raw === null || !center ? raw : raw - task.minutes / 2
      const start = first === null ? null : clamp(snap(first), DAY_START, DAY_END - task.minutes)
      const blocked =
        start === null
          ? null
          : (conflictAt(planner.get().tasks, task.id, start, task.minutes) ?? null)
      if (landing.start !== start || landing.home !== home || landing.blocked?.id !== blocked?.id) {
        landing = { task, start, blocked, home }
        setLift(landing)
      }
    }

    /** Scrolls the day while the pointer rests near its edge. */
    const drift = () => {
      const area = scroller?.current
      if (area) {
        const box = area.getBoundingClientRect()
        if (inside(box, pointer)) {
          const [low, high, value] =
            axis === "y" ? [box.top, box.bottom, pointer.y] : [box.left, box.right, pointer.x]
          const push =
            value < low + EDGE
              ? (value - low - EDGE) / EDGE
              : value > high - EDGE
                ? (value - high + EDGE) / EDGE
                : 0
          if (push !== 0) {
            area.scrollBy({ [axis === "y" ? "top" : "left"]: push * SPEED, behavior: "instant" })
            aim()
          }
        }
      }
      frame = requestAnimationFrame(drift)
    }

    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      pointer = { x: next.clientX, y: next.clientY }
      if (!lifted) {
        if (Math.hypot(pointer.x - down.x, pointer.y - down.y) < THRESHOLD) return
        lifted = true
        document.documentElement.dataset["dragging"] = ""
        setLift(landing)
        onLift?.()
        frame = requestAnimationFrame(drift)
      }
      aim()
    }

    const release = () => {
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      removeEventListener("pointermove", move)
      removeEventListener("pointerup", up)
      removeEventListener("pointercancel", cancel)
      removeEventListener("keydown", key, true)
    }

    /** Lets the ghost go back to where it was taken from. */
    const putBack = () => {
      const box = ghost.current
      if (box === null || calm() || !source.isConnected || !source.checkVisibility()) {
        setLift(null)
        return
      }
      const home = source.getBoundingClientRect()
      box
        .animate(
          [
            { transform: box.style.transform },
            { transform: `translate3d(${home.x}px, ${home.y}px, 0)`, opacity: 0.4 },
          ],
          { duration: 200, easing: "ease-out", fill: "forwards" },
        )
        .finished.then(
          () => setLift(null),
          () => setLift(null),
        )
    }

    const up = (last: PointerEvent) => {
      if (last.pointerId !== pointerId) return
      release()
      if (!lifted) return
      // The click that follows a drag belongs to the drag.
      const swallow = (click: MouseEvent) => {
        click.preventDefault()
        click.stopPropagation()
      }
      addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => removeEventListener("click", swallow, true), 0)

      const box = ghost.current?.getBoundingClientRect()
      const leaves = landing.home && task.start !== null
      const lands = landing.start !== null && landing.blocked === null
      if (box !== undefined && (leaves || lands)) leaveAt(task.id, box)
      if (leaves) {
        planner.unschedule(task.id)
        setLift(null)
      } else if (landing.start !== null && planner.schedule(task.id, landing.start)) setLift(null)
      else putBack()
    }

    const cancel = (last: PointerEvent) => {
      if (last.pointerId !== pointerId) return
      release()
      if (lifted) putBack()
    }

    const key = (press: KeyboardEvent) => {
      if (press.key !== "Escape" || !lifted) return
      press.preventDefault()
      press.stopPropagation()
      release()
      putBack()
    }

    addEventListener("pointermove", move)
    addEventListener("pointerup", up)
    addEventListener("pointercancel", cancel)
    addEventListener("keydown", key, true)
  }

  return { lift, grab, ghost: show }
}
