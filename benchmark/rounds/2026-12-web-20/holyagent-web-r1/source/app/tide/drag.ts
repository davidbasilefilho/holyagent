"use client"

import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { Task } from "./data"
import type { Tide } from "./store"
import { clamp, clashOf, fitNear, snap } from "./time"

/** Where a pointer is: over the day at a minute, over the list of waiting tasks, or elsewhere. */
export type Spot = { readonly zone: "day"; readonly minute: number } | { readonly zone: "list" }

/** Where a dragged task would land. A clash names the task in its way. */
export type Target =
  | { readonly zone: "day"; readonly start: number; readonly clash: Task | undefined }
  | { readonly zone: "list" }

interface Options {
  readonly tide: Tide
  /** Translates a point of the screen into a spot, or undefined outside of both zones. */
  readonly locate: (x: number, y: number) => Spot | undefined
  /** How many minutes a drop may move to find room; 0 refuses a taken slot instead. */
  readonly reach: number
  /** The easing and length of the way from the pointer into the slot. */
  readonly settle: { readonly duration: number; readonly easing: string }
  /** An element that scrolls along when the pointer nears its edge. */
  readonly scroller?: () => HTMLElement | null
  /** Runs when a waiting task is picked up, for a small screen that shows the day in a view of its own. */
  readonly onLift?: () => void
}

interface Grab {
  readonly task: Task
  /** The pointer's place inside the element it took. */
  readonly x: number
  readonly y: number
  readonly width: number
  /** The minutes between the start of the task and the pointer. */
  readonly minutes: number
}

const THRESHOLD = 5
/** A finger holds a task this long before it drags, so that a swipe still scrolls. */
const HOLD_MS = 220
const EDGE = 56

/** The box of an element when the point lies inside of it. */
export const boxAt = (element: Element | null, x: number, y: number) => {
  const box = element?.getBoundingClientRect()
  return box !== undefined &&
    box.width > 0 &&
    x >= box.left &&
    x <= box.right &&
    y >= box.top &&
    y <= box.bottom
    ? box
    : undefined
}

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * Drags tasks between the list and the day with a pointer. The ghost follows the pointer outside
 * of React, so that a drag stays smooth, and the state changes only when the target does.
 */
export const useTaskDrag = ({ tide, locate, reach, settle, scroller, onLift }: Options) => {
  const [grab, setGrab] = useState<Grab | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [dropped, setDropped] = useState<{ id: string; x: number; y: number } | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const latest = useRef({ tide, locate, target, scroller })
  useLayoutEffect(() => {
    latest.current = { tide, locate, target, scroller }
  })

  const moveGhost = (held: Grab) => {
    const { x, y } = pointer.current
    if (ghostRef.current !== null)
      ghostRef.current.style.transform = `translate(${x - held.x}px, ${y - held.y}px)`
  }

  useLayoutEffect(() => {
    if (grab === null) return
    const { task } = grab

    const update = () => {
      moveGhost(grab)
      const { x, y } = pointer.current
      const spot = latest.current.locate(x, y)
      setTarget((current) => {
        if (spot === undefined) return null
        if (spot.zone === "list") return current?.zone === "list" ? current : spot
        const { tasks } = latest.current.tide
        const wanted = snap(spot.minute - grab.minutes, task.minutes)
        const start = fitNear(tasks, wanted, task.minutes, task.id, reach) ?? wanted
        const clash = clashOf(tasks, start, task.minutes, task.id)
        return current?.zone === "day" && current.start === start && current.clash === clash
          ? current
          : { zone: "day", start, clash }
      })
    }

    const finish = (drop: boolean) => {
      const { tide: now, target: to } = latest.current
      if (drop && to !== null) {
        if (to.zone === "day") now.place(task, to.start)
        else if (task.start !== null) now.unschedule(task)
      }
      setDropped({ id: task.id, x: pointer.current.x - grab.x, y: pointer.current.y - grab.y })
      setGrab(null)
      setTarget(null)
      // The click that ends a drag is not a click on what lies under the pointer.
      const swallow = (event: MouseEvent) => event.stopPropagation()
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 50)
    }

    const onMove = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY }
      update()
    }
    const onUp = () => finish(true)
    const onCancel = () => finish(false)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish(false)
    }

    let frame = requestAnimationFrame(function roll() {
      frame = requestAnimationFrame(roll)
      const element = latest.current.scroller?.()
      if (element === null || element === undefined) return
      const box = element.getBoundingClientRect()
      const { x, y } = pointer.current
      if (x < box.left - 8 || x > box.right + 8 || y < box.top - 8 || y > box.bottom + 8) return
      const pull = (at: number, low: number, high: number) =>
        at < low + EDGE ? (at - low - EDGE) / 5 : at > high - EDGE ? (at - high + EDGE) / 5 : 0
      const canX = element.scrollWidth > element.clientWidth + 1
      const canY = element.scrollHeight > element.clientHeight + 1
      const dx = canX ? clamp(pull(x, box.left, box.right), -12, 12) : 0
      const dy = canY ? clamp(pull(y, box.top, box.bottom), -12, 12) : 0
      if (dx === 0 && dy === 0) return
      element.scrollBy({ left: dx, top: dy, behavior: "instant" })
      update()
    })

    update()
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey)
    document.documentElement.style.cursor = "grabbing"
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey)
      document.documentElement.style.cursor = ""
    }
  }, [grab, reach])

  // A finger that drags must not scroll the page as well. The listener is there before the touch
  // begins, because a browser decides then whether a page may stop its scrolling.
  const dragging = useRef(false)
  useLayoutEffect(() => {
    dragging.current = grab !== null
  }, [grab])
  useEffect(() => {
    const stop = (event: Event) => {
      if (dragging.current && event.cancelable) event.preventDefault()
    }
    window.addEventListener("touchmove", stop, { passive: false })
    window.addEventListener("contextmenu", stop)
    return () => {
      window.removeEventListener("touchmove", stop)
      window.removeEventListener("contextmenu", stop)
    }
  }, [])

  // The task glides from where it was let go to where it belongs now.
  const { duration, easing } = settle
  useLayoutEffect(() => {
    if (dropped === null || reducedMotion()) return
    const element = document.getElementById(`task-${dropped.id}`)
    if (element === null || element.getClientRects().length === 0) return
    const box = element.getBoundingClientRect()
    const from = `translate(${dropped.x - box.left}px, ${dropped.y - box.top}px)`
    element.animate(
      [
        { transform: from, zIndex: 5 },
        { transform: "none", zIndex: 5 },
      ],
      {
        duration,
        easing,
      },
    )
  }, [dropped, duration, easing])

  /** The handler that lets an element be picked up as `task`. */
  const pick = (task: Task) => (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    const element = event.currentTarget
    const box = element.getBoundingClientRect()
    const from = { x: event.clientX, y: event.clientY }
    const touch = event.pointerType === "touch"
    pointer.current = from

    const begin = () => {
      stop()
      const spot = task.start === null ? undefined : locate(from.x, from.y)
      const inside = spot?.zone === "day" && task.start !== null ? spot.minute - task.start : 0
      setGrab({
        task,
        x: from.x - box.left,
        y: from.y - box.top,
        width: box.width,
        minutes: clamp(inside, 0, task.minutes),
      })
      if (task.start === null) onLift?.()
    }
    const hold = touch ? setTimeout(begin, HOLD_MS) : undefined
    const onMove = (move: PointerEvent) => {
      const far = Math.hypot(move.clientX - from.x, move.clientY - from.y) > THRESHOLD
      if (!far) return
      if (touch) return stop()
      pointer.current = { x: move.clientX, y: move.clientY }
      begin()
    }
    const stop = () => {
      clearTimeout(hold)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", stop)
      window.removeEventListener("pointercancel", stop)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", stop)
    window.addEventListener("pointercancel", stop)
  }

  return {
    pick,
    ghostRef,
    /** The task on its way, with the width of the element it was taken from. */
    held: grab,
    target,
    isHeld: (id: string) => grab?.task.id === id,
  }
}

export type TaskDrag = ReturnType<typeof useTaskDrag>
