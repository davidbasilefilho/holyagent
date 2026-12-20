"use client"

import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"

/** How long after a drag ends a stray pointer click is ignored, in milliseconds. */
const CLICK_GUARD_MS = 400

/** Where a pointer drag is right now. Coordinates are viewport (client) pixels. */
export interface DragState<T> {
  readonly payload: T
  /** The pointer. */
  readonly x: number
  readonly y: number
  /** The pointer's offset inside the dragged element when it was grabbed. */
  readonly offsetX: number
  readonly offsetY: number
  /** The size of the dragged element when it was grabbed. */
  readonly width: number
  readonly height: number
}

interface Pending<T> {
  readonly payload: T
  readonly pointerId: number
  readonly startX: number
  readonly startY: number
  readonly offsetX: number
  readonly offsetY: number
  readonly width: number
  readonly height: number
  readonly element: HTMLElement
  active: boolean
  last: DragState<T> | null
}

export interface PointerDragOptions<T> {
  /** Called on every move once the drag has begun. */
  readonly onMove?: (state: DragState<T>) => void
  /** Called when the pointer is released after a drag. */
  readonly onDrop: (state: DragState<T>) => void
  /** Called when the drag is abandoned (Escape, or the pointer is cancelled). */
  readonly onCancel?: () => void
  /** Pixels the pointer must travel before a press becomes a drag. Default 4. */
  readonly threshold?: number
}

/**
 * A small pointer-drag helper: spread `bind(payload)` on each draggable element, render a ghost
 * from `drag` while it is not null, and translate `drag.x`/`drag.y` into a time in `onDrop`.
 * A press that never travels past the threshold stays a plain click. Escape cancels a drag.
 * Give draggable elements `touch-action: none` so touch drags are not taken for scrolling.
 */
export function usePointerDrag<T>(options: PointerDragOptions<T>) {
  const [drag, setDrag] = useState<DragState<T> | null>(null)
  const pending = useRef<Pending<T> | null>(null)
  /** Clicks that follow a drag (pointer clicks only, within a moment of its end) are swallowed. */
  const suppressUntil = useRef(0)
  const latest = useRef(options)

  useEffect(() => {
    latest.current = options
  })

  useEffect(() => {
    if (!drag) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      const current = pending.current
      if (current?.element.hasPointerCapture(current.pointerId)) {
        current.element.releasePointerCapture(current.pointerId)
      }
      pending.current = null
      suppressUntil.current = performance.now() + CLICK_GUARD_MS
      setDrag(null)
      latest.current.onCancel?.()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [drag])

  function bind(payload: T) {
    return {
      onPointerDown(event: ReactPointerEvent<HTMLElement>) {
        if (event.button !== 0 || !event.isPrimary) return
        const rect = event.currentTarget.getBoundingClientRect()
        pending.current = {
          payload,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          offsetX: event.clientX - rect.left,
          offsetY: event.clientY - rect.top,
          width: rect.width,
          height: rect.height,
          element: event.currentTarget,
          active: false,
          last: null,
        }
      },
      onPointerMove(event: ReactPointerEvent<HTMLElement>) {
        const current = pending.current
        if (!current || current.pointerId !== event.pointerId) return
        if (!current.active) {
          const distance = Math.hypot(event.clientX - current.startX, event.clientY - current.startY)
          if (distance < (latest.current.threshold ?? 4)) return
          current.active = true
          current.element.setPointerCapture(event.pointerId)
        }
        event.preventDefault()
        const state: DragState<T> = {
          payload: current.payload,
          x: event.clientX,
          y: event.clientY,
          offsetX: current.offsetX,
          offsetY: current.offsetY,
          width: current.width,
          height: current.height,
        }
        current.last = state
        setDrag(state)
        latest.current.onMove?.(state)
      },
      onPointerUp(event: ReactPointerEvent<HTMLElement>) {
        const current = pending.current
        if (!current || current.pointerId !== event.pointerId) return
        pending.current = null
        if (current.active && current.last) {
          suppressUntil.current = performance.now() + CLICK_GUARD_MS
          setDrag(null)
          latest.current.onDrop({ ...current.last, x: event.clientX, y: event.clientY })
        }
      },
      onPointerCancel(event: ReactPointerEvent<HTMLElement>) {
        const current = pending.current
        if (!current || current.pointerId !== event.pointerId) return
        pending.current = null
        if (current.active) {
          setDrag(null)
          latest.current.onCancel?.()
        }
      },
      onClickCapture(event: ReactMouseEvent<HTMLElement>) {
        // A keyboard-activated click has `detail` 0 and is never swallowed.
        if (event.detail === 0 || performance.now() > suppressUntil.current) return
        suppressUntil.current = 0
        event.preventDefault()
        event.stopPropagation()
      },
    }
  }

  return { drag, bind }
}
