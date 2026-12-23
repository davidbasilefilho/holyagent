"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { Task } from "./data"
import { conflictAt, usePlanner } from "./planner"
import { clock, snap } from "./time"

export interface Point {
  readonly x: number
  readonly y: number
}

/** Where a point of the page is: a minute of the day, the place for waiting tasks, or neither. */
export type Spot = number | "waiting" | null

/** The slot a task would take if it were let go now. */
export interface Preview {
  readonly task: Task
  readonly start: number
  readonly conflict: Task | null
}

interface Press {
  readonly id: string
  readonly pointerId: number
  readonly touch: boolean
  readonly origin: Point
  /** The pointer's distance from the top left corner of what it picked up, and that corner's box. */
  readonly grab: Point
  readonly width: number
  readonly height: number
}

interface Options {
  /** Reads the spot under a point. `grab` is where the pointer holds the task. */
  readonly locate: (point: Point, task: Task, grab: Point) => Spot
  /** What scrolls when the pointer nears its edge, and which way. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  readonly onStart?: (task: Task) => void
}

/** How far a mouse moves, or how long a finger rests, before a press becomes a drag. */
const THRESHOLD_PX = 5
const HOLD_MS = 260
const EDGE_PX = 56

/**
 * Dragging a task with a mouse, pen or finger. The ghost follows the pointer outside React, and the
 * page renders only when the slot under it changes. A finger has to rest first, so a swipe scrolls.
 */
export const useDrag = ({ locate, scroller, axis = "y", onStart }: Options) => {
  const planner = usePlanner()
  const [press, setPress] = useState<Press | null>(null)
  const [active, setActive] = useState(false)
  const [spot, setSpot] = useState<Spot>(null)
  const point = useRef<Point>({ x: 0, y: 0 })
  const ghostRef = useRef<HTMLDivElement>(null)

  const task = planner.tasks.find((other) => other.id === press?.id) ?? null

  const moveGhost = () => {
    const ghost = ghostRef.current
    if (ghost === null || press === null) return
    const { x, y } = point.current
    ghost.style.transform = `translate3d(${x - press.grab.x}px, ${y - press.grab.y}px, 0)`
  }

  const read = () => {
    if (task === null || press === null) return
    const next = locate(point.current, task, press.grab)
    setSpot(typeof next === "number" ? snap(next, task.minutes) : next)
  }

  const reset = () => {
    setPress(null)
    setActive(false)
    setSpot(null)
  }

  const begin = useEffectEvent(() => {
    if (task === null || press === null) return
    document.documentElement.setPointerCapture(press.pointerId)
    setActive(true)
    planner.cancelPlacing()
    onStart?.(task)
    read()
  })

  const move = useEffectEvent((event: PointerEvent) => {
    if (press === null || event.pointerId !== press.pointerId) return
    point.current = { x: event.clientX, y: event.clientY }
    if (active) {
      moveGhost()
      read()
      return
    }
    const distance = Math.hypot(event.clientX - press.origin.x, event.clientY - press.origin.y)
    if (press.touch) {
      if (distance > THRESHOLD_PX * 2) reset()
    } else if (distance > THRESHOLD_PX) begin()
  })

  const drop = useEffectEvent((event: PointerEvent) => {
    if (press === null || event.pointerId !== press.pointerId) return
    if (active && task !== null) {
      // The click that follows a drag belongs to the drag, not to what lies under the pointer.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, true), 50)
      const from = ghostRef.current?.getBoundingClientRect()
      if (typeof spot === "number") planner.schedule(task.id, spot, from)
      else if (spot === "waiting") planner.unschedule(task.id, from)
    }
    reset()
  })

  const cancel = useEffectEvent(() => reset())
  const scrollStep = useEffectEvent(() => {
    const element = scroller?.current
    if (element === null || element === undefined) return
    const box = element.getBoundingClientRect()
    const { x, y } = point.current
    if (x < box.left - 8 || x > box.right + 8 || y < box.top - 8 || y > box.bottom + 8) return
    const [at, low, high] = axis === "y" ? [y, box.top, box.bottom] : [x, box.left, box.right]
    const pull =
      at < low + EDGE_PX
        ? (at - low - EDGE_PX) / 5
        : at > high - EDGE_PX
          ? (at - high + EDGE_PX) / 5
          : 0
    if (pull === 0) return
    element.scrollBy(axis === "y" ? { top: pull } : { left: pull })
    read()
  })

  useEffect(() => {
    if (press === null) return
    const hold = press.touch ? setTimeout(() => begin(), HOLD_MS) : undefined
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", drop)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", onKey)
    return () => {
      clearTimeout(hold)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", drop)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", onKey)
    }
  }, [press])

  useEffect(() => {
    if (!active || press === null) return
    let frame = requestAnimationFrame(function step() {
      scrollStep()
      frame = requestAnimationFrame(step)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [active, press])

  // Once a finger holds a task, moving it must not scroll the page or open a menu. The browser asks
  // for this listener when the finger lands, so it is there from the start.
  const block = useEffectEvent((event: Event) => {
    if (active) event.preventDefault()
  })
  useEffect(() => {
    window.addEventListener("touchmove", block, { passive: false })
    window.addEventListener("contextmenu", block)
    return () => {
      window.removeEventListener("touchmove", block)
      window.removeEventListener("contextmenu", block)
    }
  }, [])

  useLayoutEffect(() => {
    if (active) moveGhost()
  })

  /** Props that make an element pick up `source` when it is dragged. */
  const handle = (source: Task) => ({
    "data-draggable": "",
    onPointerDown: (event: ReactPointerEvent<Element>) => {
      if (event.button !== 0 || !event.isPrimary) return
      const holder = event.currentTarget
      const box = holder.getBoundingClientRect()
      point.current = { x: event.clientX, y: event.clientY }
      setPress({
        id: source.id,
        pointerId: event.pointerId,
        touch: event.pointerType === "touch",
        origin: point.current,
        grab: { x: event.clientX - box.left, y: event.clientY - box.top },
        width: box.width,
        height: box.height,
      })
    },
  })

  const dragged = active ? task : null
  const start = typeof spot === "number" ? spot : null
  const dragPreview: Preview | null =
    dragged === null || start === null
      ? null
      : {
          task: dragged,
          start,
          conflict: conflictAt(planner.tasks, start, dragged.minutes, dragged.id),
        }

  return {
    handle,
    ghostRef,
    /** The task in the hand, or null. */
    dragged,
    /** The size of what was picked up, for a ghost of the same shape. */
    size: { width: press?.width ?? 0, height: press?.height ?? 0 },
    /** Whether letting go would put the task back with the waiting ones. */
    overWaiting: active && spot === "waiting",
    /** The slot the task in the hand, or the one being placed by keyboard, would take. */
    preview: dragPreview ?? (dragged === null ? planner.placing : null),
  }
}

export type Drag = ReturnType<typeof useDrag>

/** What a preview says in a few words: when it would start, and what is in its way. */
export const previewLabel = ({ start, conflict }: Preview) =>
  conflict === null ? clock(start) : `Overlaps ${conflict.title}`
