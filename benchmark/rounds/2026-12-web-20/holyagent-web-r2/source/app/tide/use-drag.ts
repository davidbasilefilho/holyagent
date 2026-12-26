"use client"

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react"

import { launch } from "./motion"

/** Where the pointer is while a task is dragged, and where on the task it took hold. */
export interface Grip {
  readonly x: number
  readonly y: number
  /** The distance from the top left corner of the dragged element to the pointer. */
  readonly offsetX: number
  readonly offsetY: number
  /** Whether the task was taken from its place in the day, not from the waiting list. */
  readonly fromDay: boolean
}

interface DragOptions {
  /** Called when a drag begins, before the first {@link DragOptions.over}. */
  readonly onStart?: (id: string) => void
  /** Called as the pointer moves: gives the name of the zone under it, or null outside every one. */
  readonly over: (id: string, grip: Grip) => string | null
  /** Called when the task is let go over a zone, or with null outside every zone or on Escape. */
  readonly onDrop: (id: string, zone: string | null) => void
  /** The element that scrolls while the pointer is near its edge. */
  readonly scroller?: () => HTMLElement | null
  /** Whether the ghost hangs beside the pointer, or has its origin right at it. */
  readonly ghost?: "beside" | "under"
}

const THRESHOLD = 5
const HOLD_MS = 220
const EDGE = 56
const MAX_SPEED = 14

const pull = (position: number, from: number, to: number) => {
  if (position < from + EDGE) return -Math.min(1, (from + EDGE - position) / EDGE)
  if (position > to - EDGE) return Math.min(1, (position - (to - EDGE)) / EDGE)
  return 0
}

const scrollNear = (element: HTMLElement, x: number, y: number) => {
  const box = element.getBoundingClientRect()
  if (x < box.left - 8 || x > box.right + 8 || y < box.top - 8 || y > box.bottom + 8) return false
  const wide = element.scrollWidth > element.clientWidth + 1
  const tall = element.scrollHeight > element.clientHeight + 1
  const left = wide ? pull(x, box.left, box.right) * MAX_SPEED : 0
  const top = tall ? pull(y, box.top, box.bottom) * MAX_SPEED : 0
  if (left === 0 && top === 0) return false
  element.scrollBy({ left, top, behavior: "instant" })
  return true
}

/**
 * Dragging of tasks with a mouse, a pen or a finger. A mouse drags once it moved a few pixels, so
 * a click stays a click; a finger holds for a moment first, so a swipe still scrolls. The ghost is
 * moved straight in the DOM, and only a change of place renders the vision again.
 */
export const useDrag = (options: DragOptions) => {
  const [active, setActive] = useState<{
    readonly id: string
    readonly zone: string | null
  } | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const place = useRef({ x: 0, y: 0 })
  const latest = useRef(options)
  const abort = useRef<(() => void) | null>(null)

  useEffect(() => {
    latest.current = options
  })
  useEffect(() => () => abort.current?.(), [])

  const moveGhost = () => {
    const { x, y } = place.current
    if (ghost.current) ghost.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
  }

  const attachGhost = (element: HTMLElement | null) => {
    ghost.current = element
    moveGhost()
  }

  const press =
    (id: string, fromDay: boolean) => (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
      if (event.button !== 0 || abort.current !== null) return
      if (event.target instanceof Element && event.target.closest("[data-no-drag]")) return
      const source = event.currentTarget
      const box = source.getBoundingClientRect()
      const touch = event.pointerType === "touch"
      const pointer = event.pointerId
      const origin = { x: event.clientX, y: event.clientY }
      let last = origin
      let dragging = false
      let zone: string | null = null
      let frame = 0
      let hold = 0

      const grip = (): Grip => ({
        ...last,
        offsetX: origin.x - box.left,
        offsetY: origin.y - box.top,
        fromDay,
      })

      const update = () => {
        place.current =
          latest.current.ghost === "beside" ? { x: last.x + 14, y: last.y + 18 } : last
        moveGhost()
        const next = latest.current.over(id, grip())
        if (next !== zone) {
          zone = next
          setActive({ id, zone })
        }
      }

      const loop = () => {
        const scroller = latest.current.scroller?.()
        if (scroller && scrollNear(scroller, last.x, last.y)) update()
        frame = window.requestAnimationFrame(loop)
      }

      const begin = () => {
        dragging = true
        document.documentElement.dataset["dragging"] = ""
        window.getSelection()?.removeAllRanges()
        latest.current.onStart?.(id)
        setActive({ id, zone: null })
        update()
        frame = window.requestAnimationFrame(loop)
      }

      const end = (dropped: boolean) => {
        window.clearTimeout(hold)
        window.cancelAnimationFrame(frame)
        delete document.documentElement.dataset["dragging"]
        controller.abort()
        abort.current = null
        if (!dragging) return
        // The click a mouse makes at the end of a drag would select what lies under it.
        const swallow = (click: Event) => {
          click.preventDefault()
          click.stopPropagation()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
        if (ghost.current) launch(id, ghost.current.getBoundingClientRect())
        latest.current.onDrop(id, dropped ? zone : null)
        setActive(null)
      }

      const controller = new AbortController()
      const { signal } = controller
      abort.current = () => end(false)

      window.addEventListener(
        "pointermove",
        (move) => {
          if (move.pointerId !== pointer) return
          last = { x: move.clientX, y: move.clientY }
          const distance = Math.hypot(last.x - origin.x, last.y - origin.y)
          if (dragging) update()
          else if (touch && distance > 9) end(false)
          else if (!touch && distance > THRESHOLD) begin()
        },
        { signal },
      )
      window.addEventListener(
        "pointerup",
        (up) => {
          if (up.pointerId === pointer) end(true)
        },
        { signal },
      )
      window.addEventListener(
        "pointercancel",
        (cancel) => {
          if (cancel.pointerId === pointer) end(false)
        },
        { signal },
      )
      window.addEventListener(
        "keydown",
        (key) => {
          if (key.key !== "Escape" || !dragging) return
          key.preventDefault()
          key.stopPropagation()
          end(false)
        },
        { signal, capture: true },
      )
      if (touch) {
        // A held finger must neither scroll the page nor open the browser's menu.
        window.addEventListener(
          "touchmove",
          (move) => {
            if (dragging && move.cancelable) move.preventDefault()
          },
          { signal, passive: false },
        )
        window.addEventListener(
          "contextmenu",
          (menu) => {
            menu.preventDefault()
            menu.stopImmediatePropagation()
          },
          { signal, capture: true },
        )
        hold = window.setTimeout(begin, HOLD_MS)
      }
    }

  return {
    /** The task that is being dragged, or null. */
    draggedId: active?.id ?? null,
    /** The zone the dragged task is over, or null. */
    zone: active?.zone ?? null,
    /** The pointer-down handler of an element that a task can be dragged by. */
    press,
    /** The ref of the element that follows the pointer. */
    attachGhost,
  }
}

/** Whether a point lies in an element that is shown. */
export const isOver = (element: Element | null, x: number, y: number) => {
  if (element === null) return false
  const box = element.getBoundingClientRect()
  return box.width > 0 && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}
