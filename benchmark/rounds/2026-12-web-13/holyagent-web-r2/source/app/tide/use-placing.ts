"use client"

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { DAY_END, DAY_START, STEP, type Task } from "./data"
import { glideFrom, type Timing } from "./motion"
import { clashAt, freeStarts, nearestFree, nextFree, validStart } from "./time"
import type { Tide } from "./use-tide"

/** A task on its way to a place on the day, by pointer or by keyboard. */
export interface Placing {
  readonly task: Task
  readonly mode: "drag" | "keys"
  /** Where it would land; null while the pointer is off the day. */
  readonly start: number | null
  /** The task in the way at that place, in a vision that refuses taken places. */
  readonly clash: Task | undefined
  /** Whether letting go now puts it back among the waiting tasks. */
  readonly toShelf: boolean
}

interface Options {
  /** The start under a point of the screen, or null when the point is off the day. */
  readonly locate: (x: number, y: number, task: Task, grab: Grab) => number | null
  /** `nearest` lands in the nearest free place; `refuse` says no to a taken one. */
  readonly taken: "nearest" | "refuse"
  /** How a dropped task settles from the pointer into its place. */
  readonly settle?: Timing
  /** What scrolls when a drag comes near its edge, and which way. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  readonly onBegin?: () => void
}

/** Where a drag took hold: the offset inside the item, and minutes into it for one on the day. */
export interface Grab {
  readonly x: number
  readonly y: number
}

interface Ghost {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

interface Drag {
  readonly id: string
  readonly grab: Grab
  x: number
  y: number
}

const MOVE_PX = 5
const HOLD_MS = 260
const EDGE_PX = 56

/** Finds the control that stands for a task, to move the keyboard to it. */
export const focusTask = (id: string) =>
  requestAnimationFrame(() => {
    const candidates = document.querySelectorAll<HTMLElement>(`[data-task="${CSS.escape(id)}"]`)
    for (const candidate of candidates)
      if (candidate.offsetParent !== null) {
        candidate.focus({ preventScroll: true })
        candidate.scrollIntoView({ block: "nearest", inline: "nearest" })
        return
      }
  })

/** Everything that moves a task onto and along the day: dragging, and its keyboard alternative. */
export function usePlacing(tide: Tide, options: Options) {
  const [placing, setPlacing] = useState<Placing | null>(null)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const landing = useRef<{ readonly id: string; readonly from: DOMRect } | null>(null)
  const { tasks } = tide

  // The window listeners of a drag outlive a render, so they read the current values from here.
  const live = useRef({ tide, options, placing })
  useLayoutEffect(() => {
    live.current = { tide, options, placing }
  })

  // A finger that has picked a task up must not scroll the page along with it.
  useEffect(() => {
    const hold = (event: TouchEvent) => {
      if (drag.current !== null && event.cancelable) event.preventDefault()
    }
    document.addEventListener("touchmove", hold, { passive: false })
    return () => document.removeEventListener("touchmove", hold)
  }, [])

  const settleMs = options.settle?.duration
  const settleEasing = options.settle?.easing
  useLayoutEffect(() => {
    const land = landing.current
    if (land === null) return
    landing.current = null
    if (settleMs === undefined || settleEasing === undefined) return
    const element = document.querySelector(`[data-block="${CSS.escape(land.id)}"]`)
    if (element !== null)
      glideFrom(element, land.from, { duration: settleMs, easing: settleEasing })
  }, [tasks, settleMs, settleEasing])

  const resolve = (task: Task, wanted: number | null): number | null => {
    if (wanted === null) return null
    const start = validStart(wanted, task.minutes)
    return live.current.options.taken === "refuse"
      ? start
      : nearestFree(live.current.tide.tasks, start, task.minutes, task.id)
  }

  const show = (task: Task, mode: Placing["mode"], start: number | null, toShelf = false) => {
    const before = live.current.placing
    if (
      before?.task.id === task.id &&
      before.mode === mode &&
      before.start === start &&
      before.toShelf === toShelf
    )
      return
    const clash =
      start === null ? undefined : clashAt(live.current.tide.tasks, start, task.minutes, task.id)
    const next = { task, mode, start, clash, toShelf }
    live.current = { ...live.current, placing: next }
    setPlacing(next)
  }

  const end = () => {
    live.current = { ...live.current, placing: null }
    setPlacing(null)
  }

  /** Follows the pointer: the ghost under it, and the place on the day it points at. */
  const follow = () => {
    const held = drag.current
    if (held === null) return
    if (ghostRef.current !== null)
      ghostRef.current.style.transform = `translate3d(${held.x - held.grab.x}px, ${held.y - held.grab.y}px, 0)`
    const task = live.current.tide.find(held.id)
    if (task === undefined) return
    const over = document.elementFromPoint(held.x, held.y)
    const toShelf = task.start !== null && over?.closest("[data-shelf]") != null
    const start = toShelf
      ? null
      : resolve(task, live.current.options.locate(held.x, held.y, task, held.grab))
    show(task, "drag", start, toShelf)
  }

  const autoscroll = () => {
    const held = drag.current
    if (held === null) return
    const scroller = live.current.options.scroller?.current
    if (scroller != null) {
      const box = scroller.getBoundingClientRect()
      const inside =
        held.x > box.left && held.x < box.right && held.y > box.top && held.y < box.bottom
      if (inside) {
        const alongX = live.current.options.axis === "x"
        const place = alongX ? held.x - box.left : held.y - box.top
        const size = alongX ? box.width : box.height
        const push =
          place < EDGE_PX ? place - EDGE_PX : place > size - EDGE_PX ? place - size + EDGE_PX : 0
        if (push !== 0) {
          scroller.scrollBy({ [alongX ? "left" : "top"]: push / 5, behavior: "instant" })
          follow()
        }
      }
    }
    requestAnimationFrame(autoscroll)
  }

  /** Takes hold of an item. A mouse drags after a few pixels, a finger after a short hold. */
  const hold =
    (task: Task, loose = false) =>
    (event: ReactPointerEvent<Element>) => {
      if (event.button !== 0 || drag.current !== null) return
      if ((event.target as Element).closest("[data-no-drag]") !== null) return
      const item = event.currentTarget
      const from = { x: event.clientX, y: event.clientY }
      // A loose hold is on a drawing, not on an item: the ghost starts under the pointer.
      const box = loose
        ? new DOMRect(from.x - 20, from.y - 20, 40, 40)
        : item.getBoundingClientRect()
      const touch = event.pointerType === "touch"
      const { pointerId } = event
      const listeners = new AbortController()
      const { signal } = listeners

      const begin = (x: number, y: number) => {
        drag.current = { id: task.id, grab: { x: from.x - box.left, y: from.y - box.top }, x, y }
        setGhost({
          x: x - from.x + box.left,
          y: y - from.y + box.top,
          width: box.width,
          height: box.height,
        })
        document.documentElement.dataset["dragging"] = "true"
        live.current.options.onBegin?.()
        follow()
        requestAnimationFrame(autoscroll)
      }
      const timer = touch ? setTimeout(() => begin(from.x, from.y), HOLD_MS) : undefined

      const finish = (dropped: boolean) => {
        clearTimeout(timer)
        listeners.abort()
        if (drag.current === null) return
        const target = live.current.placing
        const rect = ghostRef.current?.getBoundingClientRect()
        drag.current = null
        delete document.documentElement.dataset["dragging"]
        setGhost(null)
        end()
        // The click that ends a drag is not a press of the item.
        const swallow = (click: MouseEvent) => {
          click.stopPropagation()
          click.preventDefault()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
        if (!dropped || target === null) return
        if (target.toShelf) live.current.tide.unschedule(task.id)
        else if (target.start !== null && live.current.tide.place(task.id, target.start)) {
          if (rect !== undefined) landing.current = { id: task.id, from: rect }
        }
      }

      window.addEventListener(
        "pointermove",
        (move) => {
          if (move.pointerId !== pointerId) return
          if (drag.current !== null) {
            drag.current.x = move.clientX
            drag.current.y = move.clientY
            follow()
            return
          }
          if (Math.hypot(move.clientX - from.x, move.clientY - from.y) < MOVE_PX) return
          if (touch) finish(false)
          else begin(move.clientX, move.clientY)
        },
        { signal },
      )
      window.addEventListener("pointerup", () => finish(true), { signal })
      window.addEventListener("pointercancel", () => finish(false), { signal })
      window.addEventListener(
        "keydown",
        (key) => {
          if (key.key === "Escape") finish(false)
        },
        { signal },
      )
    }

  /** Begins to place a task without a pointer, at the first place from now on where it fits. */
  const begin = (task: Task) => {
    const from = task.start ?? Math.ceil(tide.now / STEP) * STEP
    const start =
      task.start ?? nextFree(tide.tasks, Math.max(from, DAY_START), task.minutes, task.id)
    if (start === null) {
      tide.say(`The day has no room left for ${task.title}`)
      return
    }
    options.onBegin?.()
    show(task, "keys", start)
  }

  /** Moves the preview: to the next place that fits, or by the step where taken ones are shown. */
  const shift = (by: number) => {
    if (placing === null || placing.start === null) return
    const { task, start } = placing
    const wanted = validStart(start + by, task.minutes)
    if (options.taken === "refuse") {
      show(task, "keys", wanted)
      return
    }
    const starts = freeStarts(tide.tasks, task.minutes, task.id)
    const next =
      by > 0 ? starts.find((free) => free >= wanted) : starts.findLast((free) => free <= wanted)
    if (next !== undefined) show(task, "keys", next)
  }

  const confirm = () => {
    if (placing === null || placing.start === null) return
    const { task, start } = placing
    if (!tide.place(task.id, start)) return
    end()
    focusTask(task.id)
  }

  const cancel = () => {
    if (placing === null) return
    const { id } = placing.task
    end()
    focusTask(id)
  }

  const onKeyDown = (event: ReactKeyboardEvent) => {
    const by = {
      ArrowUp: -STEP,
      ArrowLeft: -STEP,
      ArrowDown: STEP,
      ArrowRight: STEP,
      PageUp: -60,
      PageDown: 60,
      Home: DAY_START - DAY_END,
      End: DAY_END - DAY_START,
    }[event.key]
    if (by !== undefined) shift(by)
    else if (event.key === "Escape") cancel()
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return { placing, ghost, ghostRef, hold, begin, shift, confirm, cancel, onKeyDown }
}

export type PlacingApi = ReturnType<typeof usePlacing>
