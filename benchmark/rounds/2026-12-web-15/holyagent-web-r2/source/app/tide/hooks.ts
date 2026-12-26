"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import type { Task } from "./data"
import { createPlanner, type Planner, type PlannerState } from "./planner"

/** A planner of its own for a vision, with its clock running while the vision is shown. */
export const usePlanner = () => {
  const [planner] = useState(createPlanner)
  const state = useSyncExternalStore(planner.subscribe, planner.getState, planner.getState)
  useEffect(() => planner.run(), [planner])
  return { planner, state }
}

export const prefersStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** Moves the keyboard to the first of these that is there once the page has caught up. */
export const focusSoon = (...targets: ReadonlyArray<string | Element | null>) => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      for (const target of targets) {
        const candidates =
          typeof target === "string" ? [...document.querySelectorAll(target)] : [target]
        const element = candidates.find((entry) =>
          entry?.checkVisibility({ visibilityProperty: true }),
        )
        if (element instanceof HTMLElement) {
          element.focus()
          return
        }
      }
    }),
  )
}

/** Scrolls a part of the page into view, for an action that continues there. */
export const reveal = (selector: string) =>
  document
    .querySelector(selector)
    ?.scrollIntoView({ block: "nearest", behavior: prefersStill() ? "instant" : "smooth" })

/** The selector of the control that stands for a task, wherever it is shown. */
export const taskSelector = (id: string) => `[data-task="${id}"]`

interface Point {
  readonly x: number
  readonly y: number
}

/** What is being dragged, with the size and grip of what the pointer picked up. */
export interface Dragged {
  readonly id: string
  readonly width: number
  readonly height: number
  readonly grip: Point
  readonly at: Point
}

interface DragOptions {
  readonly planner: Planner
  /** The time under a point in minutes after midnight, or null off the timeline. */
  readonly minuteAt: (point: Point) => number | null
  /** Whether a point is where waiting tasks live, so a scheduled task goes back there. */
  readonly isShelf: (point: Point) => boolean
  /** The box that scrolls when a task is held near its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly onBegin?: (task: Task) => void
  /** A press that never became a drag, for a shape that has no control of its own. */
  readonly onTap?: (task: Task) => void
}

const MOVE_PX = 5
const HOLD_MS = 260
const EDGE_PX = 64

/**
 * Drags tasks with a pointer: a mouse drags at once, and a finger after a short hold, so a swipe
 * still scrolls. `ghost` follows the pointer without rendering React again.
 */
export const useTaskDrag = ({
  planner,
  minuteAt,
  isShelf,
  scroller,
  onBegin,
  onTap,
}: DragOptions) => {
  const [dragged, setDragged] = useState<Dragged | null>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const cancel = useRef<(() => void) | null>(null)

  useEffect(() => () => cancel.current?.(), [])

  const begin = (event: ReactPointerEvent<HTMLElement | SVGElement>, task: Task) => {
    if (event.button !== 0 || (event.target as Element).closest("[data-nodrag]") !== null) return
    cancel.current?.()
    const touch = event.pointerType !== "mouse"
    const box = event.currentTarget.getBoundingClientRect()
    const pointer = event.pointerId
    const from: Point = { x: event.clientX, y: event.clientY }
    const pressedMinute = task.start === null ? null : minuteAt(from)
    const hold = task.start === null || pressedMinute === null ? 0 : pressedMinute - task.start
    let last = from
    let active = false
    let frame = 0

    const target = () => {
      const minute = minuteAt(last)
      if (minute === null) planner.clearPreview()
      else planner.setPreview(task.id, minute - hold)
    }
    const follow = () => {
      const area = scroller?.current
      if (area !== null && area !== undefined) {
        const edge = area.getBoundingClientRect()
        const inside =
          last.x > edge.left && last.x < edge.right && last.y > edge.top && last.y < edge.bottom
        if (inside) {
          const pull = (near: number, far: number) =>
            near < EDGE_PX ? (near - EDGE_PX) / 6 : far < EDGE_PX ? (EDGE_PX - far) / 6 : 0
          const left = area.scrollLeft
          const top = area.scrollTop
          area.scrollBy(
            pull(last.x - edge.left, edge.right - last.x),
            pull(last.y - edge.top, edge.bottom - last.y),
          )
          if (left !== area.scrollLeft || top !== area.scrollTop) target()
        }
      }
      frame = requestAnimationFrame(follow)
    }
    const place = () => {
      if (ghost.current !== null)
        ghost.current.style.translate = `${last.x - from.x}px ${last.y - from.y}px`
    }
    const lift = () => {
      active = true
      setDragged({
        id: task.id,
        width: box.width,
        height: box.height,
        grip: { x: from.x - box.x, y: from.y - box.y },
        at: { x: box.x, y: box.y },
      })
      document.documentElement.dataset["dragging"] = ""
      onBegin?.(task)
      frame = requestAnimationFrame(follow)
    }
    const end = () => {
      clearTimeout(holding)
      cancelAnimationFrame(frame)
      removeEventListener("pointermove", move)
      removeEventListener("pointerup", drop)
      removeEventListener("pointercancel", end)
      removeEventListener("keydown", key, true)
      removeEventListener("touchmove", still)
      removeEventListener("contextmenu", still)
      delete document.documentElement.dataset["dragging"]
      cancel.current = null
      if (!active) return
      active = false
      planner.clearPreview()
      setDragged(null)
    }
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      last = { x: next.clientX, y: next.clientY }
      if (!active) {
        if (Math.hypot(last.x - from.x, last.y - from.y) < (touch ? 10 : MOVE_PX)) return
        // A finger that moves before the hold is over is scrolling.
        if (touch) return end()
        lift()
      }
      place()
      target()
    }
    const drop = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      if (active) {
        // The click that follows a drop belongs to the drag, not to what is under it.
        const swallow = (click: Event) => {
          click.stopPropagation()
          click.preventDefault()
        }
        addEventListener("click", swallow, { capture: true, once: true })
        setTimeout(() => removeEventListener("click", swallow, true), 0)
        const { preview } = planner.getState()
        if (preview?.id === task.id) planner.schedule(task.id, preview.start)
        else if (task.start !== null && isShelf(last)) planner.unschedule(task.id)
      } else onTap?.(task)
      end()
    }
    const key = (next: KeyboardEvent) => {
      if (next.key !== "Escape" || !active) return
      next.stopPropagation()
      next.preventDefault()
      end()
    }
    const still = (next: Event) => {
      if (active && next.cancelable) next.preventDefault()
    }
    const holding = touch ? setTimeout(lift, HOLD_MS) : undefined
    addEventListener("pointermove", move)
    addEventListener("pointerup", drop)
    addEventListener("pointercancel", end)
    addEventListener("keydown", key, true)
    addEventListener("touchmove", still, { passive: false })
    addEventListener("contextmenu", still)
    cancel.current = end
  }

  return { dragged, ghost, begin }
}

/** Keeps the place a task is steered to in view, marked `data-preview` on the timeline. */
export const usePreviewInView = ({ placing, preview }: PlannerState) => {
  const start = placing ? preview?.start : undefined
  useEffect(() => {
    if (start !== undefined)
      document
        .querySelector("[data-preview]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [start])
}

interface FlipOptions {
  readonly duration: number
  readonly easing: string
}

/**
 * Moves every element marked `data-flip` from where it was to where a change put it. A dragged task
 * starts from its ghost, marked `data-ghost`, so a drop settles from where it was let go.
 */
export const useFlip = (
  planner: Planner,
  tasks: ReadonlyArray<Task>,
  { duration, easing }: FlipOptions,
) => {
  const before = useRef<Map<string, DOMRect> | null>(null)

  useEffect(
    () =>
      planner.onMove(() => {
        const boxes = new Map<string, DOMRect>()
        for (const attribute of ["flip", "ghost"])
          for (const element of document.querySelectorAll<HTMLElement>(`[data-${attribute}]`)) {
            const box = element.getBoundingClientRect()
            const key = element.dataset[attribute]
            if (key !== undefined && box.width > 0) boxes.set(key, box)
          }
        before.current = boxes
      }),
    [planner],
  )

  useLayoutEffect(() => {
    const boxes = before.current
    before.current = null
    if (boxes === null || prefersStill()) return
    for (const element of document.querySelectorAll<HTMLElement>("[data-flip]")) {
      const old = boxes.get(element.dataset["flip"] ?? "")
      const box = element.getBoundingClientRect()
      if (old === undefined || box.width === 0) continue
      const x = old.x - box.x
      const y = old.y - box.y
      if (Math.abs(x) + Math.abs(y) < 1) continue
      element.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], { duration, easing })
    }
  }, [tasks, duration, easing])
}
