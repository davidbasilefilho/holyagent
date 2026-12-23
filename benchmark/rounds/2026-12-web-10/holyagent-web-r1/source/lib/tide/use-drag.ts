import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { clampStart, type Task } from "./model"

/** Where a dragged task is: over a slot of the timeline, over the shelf of waiting tasks or neither. */
export interface Hover {
  readonly start: number | null
  readonly shelf: boolean
}

export interface Drag extends Hover {
  readonly taskId: string
  /** Where the pointer was when the drag began, for the first paint of what follows it. */
  readonly x: number
  readonly y: number
}

/** How a dropped task moves from the pointer to its place. */
export interface Settle {
  readonly duration: number
  readonly easing: string
}

interface DragOptions {
  /** The time of day under a point, in minutes, or null when the point is not over the timeline. */
  readonly locate: (x: number, y: number) => number | null
  readonly onStart: () => void
  readonly onDrop: (task: Task, hover: Hover) => void
  readonly settle: Settle | null
}

const SLOP = 5
const HOLD_MS = 240
const EDGE = 52

export const prefersCalm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

const shown = (element: Element) => element.getClientRects().length > 0

const within = (box: DOMRect, x: number, y: number) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

/** The first element for `selector` that is on screen, as several layouts may hold one. */
export const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find(shown)

const overShelf = (x: number, y: number) =>
  [...document.querySelectorAll("[data-shelf]")].some(
    (shelf) => shown(shelf) && within(shelf.getBoundingClientRect(), x, y),
  )

/** How far to scroll in one frame for a pointer at `at` between `from` and `to`. */
const push = (at: number, from: number, to: number) =>
  at < from + EDGE
    ? -Math.min(14, (from + EDGE - at) / 4)
    : at > to - EDGE
      ? Math.min(14, (at - to + EDGE) / 4)
      : 0

const autoscroll = (x: number, y: number) => {
  for (const area of document.querySelectorAll<HTMLElement>("[data-scroller]")) {
    const box = area.getBoundingClientRect()
    if (!within(box, x, y)) continue
    if (area.scrollHeight > area.clientHeight) area.scrollTop += push(y, box.top, box.bottom)
    if (area.scrollWidth > area.clientWidth) area.scrollLeft += push(x, box.left, box.right)
  }
  if (document.documentElement.scrollHeight > window.innerHeight)
    window.scrollBy(0, push(y, 0, window.innerHeight))
}

/** Moves the element of a task from where the pointer let it go to where it now lies. */
const settleFrom = (from: DOMRect, id: string, settle: Settle) => {
  const item = visible(`[data-item="${CSS.escape(id)}"]`)
  if (item === undefined || prefersCalm()) return
  const to = item.getBoundingClientRect()
  item.animate(
    { transform: [`translate(${from.left - to.left}px, ${from.top - to.top}px)`, "none"] },
    { duration: settle.duration, easing: settle.easing, composite: "add" },
  )
}

const swallowClick = () => {
  const stop = (event: MouseEvent) => {
    event.stopPropagation()
    event.preventDefault()
  }
  window.addEventListener("click", stop, { capture: true, once: true })
  window.setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 60)
}

/**
 * Dragging a task with a pointer. A mouse drags after a few pixels; a finger drags at once from an
 * element marked `data-grip`, and after a short hold from anywhere else, so a swipe still scrolls.
 * The timeline and the page scroll when the pointer nears their edge, and Escape gives up.
 */
export const useDrag = ({ locate, onStart, onDrop, settle }: DragOptions) => {
  const [drag, setDrag] = useState<Drag | null>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const active = useRef(false)
  const abort = useRef<AbortController>(null)

  useEffect(() => {
    // A finger that drags must not scroll the page too, which only a listener that is not passive
    // and is there before the touch begins can prevent.
    const hold = (event: TouchEvent) => {
      if (active.current && event.cancelable) event.preventDefault()
    }
    window.addEventListener("touchmove", hold, { passive: false })
    return () => {
      window.removeEventListener("touchmove", hold)
      abort.current?.abort()
    }
  }, [])

  const begin = (task: Task, event: ReactPointerEvent<Element>) => {
    if (event.button !== 0 || !event.isPrimary) return
    const touch = event.pointerType !== "mouse"
    const grip = event.target instanceof Element && event.target.closest("[data-grip]") !== null
    const from = { x: event.clientX, y: event.clientY }
    const grabbed = locate(from.x, from.y)
    const offset =
      task.start !== null && grabbed !== null
        ? Math.min(task.minutes, Math.max(0, grabbed - task.start))
        : Math.min(task.minutes / 2, 30)
    let at = from
    let last: Hover = { start: null, shelf: false }
    let frame = 0
    let timeout = 0
    const listeners = new AbortController()
    abort.current?.abort()
    abort.current = listeners
    const { signal } = listeners

    const look = (): Hover => {
      if (overShelf(at.x, at.y)) return { start: null, shelf: true }
      const minutes = locate(at.x, at.y)
      return {
        start: minutes === null ? null : clampStart(minutes - offset, task.minutes),
        shelf: false,
      }
    }
    const follow = () => {
      if (ghost.current !== null)
        ghost.current.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`
      autoscroll(at.x, at.y)
      const next = look()
      if (next.start !== last.start || next.shelf !== last.shelf) {
        last = next
        setDrag({ taskId: task.id, ...from, ...next })
      }
      frame = requestAnimationFrame(follow)
    }
    const activate = () => {
      if (active.current) return
      active.current = true
      window.clearTimeout(timeout)
      document.documentElement.dataset["dragging"] = ""
      window.getSelection()?.removeAllRanges()
      last = look()
      onStart()
      setDrag({ taskId: task.id, ...from, ...last })
      frame = requestAnimationFrame(follow)
    }
    const end = () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
      listeners.abort()
      active.current = false
      delete document.documentElement.dataset["dragging"]
    }
    const finish = (hover: Hover | null) => {
      const dragged = active.current
      const box = ghost.current?.firstElementChild?.getBoundingClientRect()
      end()
      if (!dragged) return
      swallowClick()
      flushSync(() => {
        if (hover !== null) onDrop(task, hover)
        setDrag(null)
      })
      if (box !== undefined && settle !== null) settleFrom(box, task.id, settle)
    }

    window.addEventListener(
      "pointermove",
      (move) => {
        if (move.pointerId !== event.pointerId) return
        at = { x: move.clientX, y: move.clientY }
        if (active.current) return
        if (Math.hypot(at.x - from.x, at.y - from.y) < SLOP) return
        if (!touch || grip) activate()
        else end()
      },
      { signal },
    )
    window.addEventListener("pointerup", () => finish(active.current ? look() : null), { signal })
    window.addEventListener("pointercancel", () => finish(null), { signal })
    window.addEventListener("blur", () => finish(null), { signal })
    window.addEventListener(
      "keydown",
      (key) => {
        if (key.key !== "Escape" || !active.current) return
        key.preventDefault()
        key.stopPropagation()
        finish(null)
      },
      { signal, capture: true },
    )
    if (touch) {
      window.addEventListener("contextmenu", (menu) => menu.preventDefault(), { signal })
      if (!grip) timeout = window.setTimeout(activate, HOLD_MS)
    }
  }

  return { drag, ghost, begin }
}
