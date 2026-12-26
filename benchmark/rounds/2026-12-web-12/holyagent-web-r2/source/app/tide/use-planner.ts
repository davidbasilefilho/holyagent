"use client"

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { DAY_END, DAY_START, STEP, type Task } from "./data"
import { clock, land, type Landing, nextFree } from "./plan"
import type { Tide } from "./use-tide"

/** What lies under the pointer: a time on the timeline, the waiting list, or nothing. */
export type Spot = number | "waiting" | null

interface Drag {
  readonly id: string
  readonly spot: "waiting" | Landing | null
}

/** Where a task would land if it were put down now, by pointer or by keyboard. */
export interface Preview extends Landing {
  readonly task: Task
}

interface Settle {
  readonly duration: number
  readonly easing: string
}

interface Options {
  /** The time or area at a point of the screen. */
  readonly locate: (x: number, y: number) => Spot
  /** How far, in minutes, a drop may slide to a free place. */
  readonly reach: number
  /** How a task moves into its place after a drop, or null when the vision draws that itself. */
  readonly settle: Settle | null
  /** The element that scrolls under a drag near its edge. */
  readonly scroller?: string
  readonly onPick?: () => void
}

const HOLD_MS = 220
const THRESHOLD = 5
const EDGE = 56

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

const placed = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-flip="${CSS.escape(id)}"]`)].find(
    (element) => element.offsetParent !== null,
  )

/** Moves an element from where something was to where it now is. */
const glideFrom = (id: string, from: DOMRect | undefined, settle: Settle | null) => {
  const element = placed(id)
  if (element === undefined || from === undefined || from.width === 0) return
  if (settle === null || calm()) return
  const to = element.getBoundingClientRect()
  element.animate(
    {
      translate: [`${from.left - to.left}px ${from.top - to.top}px`, "0px 0px"],
      zIndex: ["5", "5"],
    },
    settle,
  )
}

/**
 * Putting tasks on the timeline, by dragging with a mouse, a pen or a held finger, and by a placing
 * mode that needs only buttons or arrow keys. Both show the same preview.
 */
export const usePlanner = (tide: Tide, options: Options) => {
  const [drag, setDrag] = useState<Drag | null>(null)
  const [placing, setPlacing] = useState<{
    readonly id: string
    readonly start: number
  } | null>(null)
  const ghost = useRef<HTMLDivElement | null>(null)
  const point = useRef({ x: 0, y: 0 })
  const moved = useRef(false)
  const cancelDrag = useRef<(() => void) | null>(null)

  useEffect(() => () => cancelDrag.current?.(), [])

  const { locate, reach, settle, scroller, onPick } = options
  const latest = useRef({ locate, tide })
  useEffect(() => {
    latest.current = { locate, tide }
  })

  const find = (id: string) => tide.tasks.find((task) => task.id === id)

  /** Runs a change that moves a task and lets it travel from its old place to the new one. */
  const travel = (id: string, change: () => void) => {
    const from = placed(id)?.getBoundingClientRect()
    flushSync(change)
    glideFrom(id, from, settle)
  }

  const moveGhost = () => {
    if (ghost.current === null) return
    ghost.current.style.transform = `translate3d(${point.current.x}px, ${point.current.y}px, 0)`
    // The label hangs on the side of the pointer that has room for it.
    ghost.current.dataset["side"] = point.current.x > window.innerWidth * 0.55 ? "left" : "right"
  }

  const pick = (task: Task) => (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    if (event.target instanceof Element && event.target.closest("[data-still]") !== null) return
    const touch = event.pointerType === "touch"
    const origin = { x: event.clientX, y: event.clientY }
    point.current = origin
    moved.current = false
    const pointer = event.pointerId
    // A placed task keeps the minute it was grabbed at under the pointer.
    const at = locate(origin.x, origin.y)
    const grab = task.start !== null && typeof at === "number" ? at - task.start : 0
    let active = false
    let entered = false
    let frame = 0
    let key = ""

    const update = () => {
      const { locate: where, tide: current } = latest.current
      const found = where(point.current.x, point.current.y)
      const spot =
        typeof found === "number"
          ? land(current.tasks, task.id, task.minutes, found - grab, reach)
          : found
      const next =
        spot === null || spot === "waiting"
          ? String(spot)
          : `${spot.start}-${spot.blocker?.id ?? ""}`
      if (next === key) return spot
      key = next
      setDrag({ id: task.id, spot })
      return spot
    }

    const scroll = () => {
      frame = requestAnimationFrame(scroll)
      const element = scroller === undefined ? null : document.querySelector(scroller)
      const { x, y } = point.current
      if (element !== null) {
        const box = element.getBoundingClientRect()
        const inside = x > box.left && x < box.right && y > box.top - 24 && y < box.bottom + 24
        if (inside) {
          const push = (near: number, far: number) =>
            near < EDGE ? (near - EDGE) / 5 : far < EDGE ? (EDGE - far) / 5 : 0
          // A task that comes in over the edge must not scroll the day before it has arrived.
          entered ||= y - box.top > EDGE && box.bottom - y > EDGE
          if (entered && element.scrollHeight > element.clientHeight + 1)
            element.scrollTop += Math.max(-14, Math.min(14, push(y - box.top, box.bottom - y)))
          if (element.scrollWidth > element.clientWidth + 1)
            element.scrollLeft += Math.max(-14, Math.min(14, push(x - box.left, box.right - x)))
        }
      }
      // Where the timeline does not scroll by itself, the page does.
      const scrolls =
        element !== null &&
        (element.scrollHeight > element.clientHeight + 1 ||
          element.scrollWidth > element.clientWidth + 1)
      if (!scrolls) {
        if (y < EDGE) window.scrollBy(0, -10)
        else if (y > window.innerHeight - EDGE) window.scrollBy(0, 10)
      }
      update()
    }

    const begin = () => {
      active = true
      moved.current = true
      setPlacing(null)
      document.documentElement.dataset["dragging"] = ""
      onPick?.()
      update()
      frame = requestAnimationFrame(scroll)
    }

    const hold = touch ? window.setTimeout(begin, HOLD_MS) : 0

    const end = () => {
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey, true)
      document.removeEventListener("touchmove", onTouch)
      cancelDrag.current = null
      // A click follows the release, so it is told apart from a plain press until it has passed.
      setTimeout(() => {
        moved.current = false
      })
    }
    const onCancel = () => {
      end()
      if (active) setDrag(null)
    }
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointer) return
      point.current = { x: move.clientX, y: move.clientY }
      const distance = Math.hypot(move.clientX - origin.x, move.clientY - origin.y)
      if (!active) {
        if (distance < THRESHOLD) return
        // A finger that moves before the hold is over is scrolling.
        if (touch) return end()
        begin()
      }
      moveGhost()
    }
    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointer) return
      const spot = active ? update() : null
      const from = ghost.current?.firstElementChild?.getBoundingClientRect()
      end()
      if (!active) return
      const current = latest.current.tide
      flushSync(() => {
        setDrag(null)
        if (spot === "waiting") current.unschedule(task.id)
        else if (spot !== null && spot !== undefined) current.schedule(task.id, spot.start)
      })
      glideFrom(task.id, from, settle)
    }
    const onKey = (press: KeyboardEvent) => {
      if (press.key === "Escape") {
        press.stopPropagation()
        onCancel()
      }
    }
    const onTouch = (move: TouchEvent) => {
      if (active && move.cancelable) move.preventDefault()
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey, true)
    document.addEventListener("touchmove", onTouch, { passive: false })
    cancelDrag.current = end
  }

  const placingTask = placing === null ? undefined : find(placing.id)
  const dragTask = drag === null ? undefined : find(drag.id)

  let preview: Preview | null = null
  if (dragTask !== undefined && drag !== null && drag.spot !== null && drag.spot !== "waiting")
    preview = { ...drag.spot, task: dragTask }
  else if (placing !== null && placingTask !== undefined)
    preview = {
      ...land(tide.tasks, placing.id, placingTask.minutes, placing.start, 0),
      task: placingTask,
    }

  useEffect(() => {
    if (placing === null) return
    document.querySelector("[data-preview]")?.scrollIntoView({
      block: "center",
      inline: "center",
      behavior: calm() ? "auto" : "smooth",
    })
  }, [placing])

  return {
    /** The task being dragged by a pointer, and whether it hangs over the waiting list. */
    dragged: dragTask,
    overWaiting: drag?.spot === "waiting",
    preview,
    /** The task being placed with buttons or keys. */
    placing: placingTask,
    travel,

    /** Handlers for an element a task is dragged by. */
    grip: (task: Task) => ({
      onPointerDown: pick(task),
      onClickCapture: (event: { stopPropagation: () => void; preventDefault: () => void }) => {
        if (!moved.current) return
        event.preventDefault()
        event.stopPropagation()
      },
      onDragStart: (event: { preventDefault: () => void }) => event.preventDefault(),
      onContextMenu: (event: { preventDefault: () => void; nativeEvent: MouseEvent }) => {
        const native = event.nativeEvent
        if (native instanceof PointerEvent && native.pointerType === "touch") event.preventDefault()
      },
    }),
    /** The element that follows the pointer; its first child is what moves into place. */
    ghost: (element: HTMLDivElement | null) => {
      ghost.current = element
      moveGhost()
    },

    place: (id: string) => {
      const task = find(id)
      if (task === undefined) return
      const start = task.start ?? nextFree(tide.tasks, id, task.minutes, tide.now)
      onPick?.()
      tide.select(id)
      setPlacing({ id, start: start ?? Math.floor(tide.now / STEP) * STEP })
    },
    nudge: (minutes: number) => {
      if (placing === null || placingTask === undefined) return
      const start = Math.min(
        DAY_END - placingTask.minutes,
        Math.max(DAY_START, placing.start + minutes),
      )
      setPlacing({ ...placing, start })
    },
    confirm: () => {
      if (placing === null || preview === null || preview.blocker !== undefined) return
      const { id, start } = placing
      travel(id, () => {
        setPlacing(null)
        tide.schedule(id, start)
      })
    },
    cancel: () => {
      if (placing === null) return
      setPlacing(null)
      document.querySelector<HTMLElement>(`[data-focus="${CSS.escape(placing.id)}"]`)?.focus()
    },
  }
}

export type Planner = ReturnType<typeof usePlanner>

/** The preview in words: where the task would land, or what is in the way. */
export const previewWords = ({ start, blocker, task }: Preview) =>
  blocker === undefined
    ? `${clock(start)} to ${clock(start + task.minutes)}, free`
    : `${clock(start)} is taken by ${blocker.title}`
