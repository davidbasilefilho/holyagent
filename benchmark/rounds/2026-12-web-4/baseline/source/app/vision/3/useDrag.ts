"use client"

import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"

/**
 * A pointer drag that works on SVG arcs as well as HTML rows (the shared helper is typed for HTML
 * elements only). A press that never travels stays a click; Escape cancels a drag under way.
 */

export interface Drag<T> {
  readonly payload: T
  readonly x: number
  readonly y: number
  readonly offsetX: number
  readonly offsetY: number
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
  readonly element: Element
  active: boolean
  last: Drag<T> | null
}

export interface DragOptions<T> {
  readonly onStart?: (drag: Drag<T>) => void
  readonly onMove?: (drag: Drag<T>) => void
  readonly onDrop: (drag: Drag<T>) => void
  readonly onCancel?: () => void
}

const THRESHOLD = 5

export function useDrag<T>(options: DragOptions<T>) {
  const [drag, setDrag] = useState<Drag<T> | null>(null)
  const pending = useRef<Pending<T> | null>(null)
  const suppressClick = useRef(false)
  const latest = useRef(options)

  useEffect(() => {
    latest.current = options
  })

  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      const current = pending.current
      if (current?.element.hasPointerCapture(current.pointerId)) {
        current.element.releasePointerCapture(current.pointerId)
      }
      pending.current = null
      suppressClick.current = true
      setDrag(null)
      latest.current.onCancel?.()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [dragging])

  function bind(payload: T) {
    return {
      onPointerDown(event: ReactPointerEvent<Element>) {
        suppressClick.current = false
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
      onPointerMove(event: ReactPointerEvent<Element>) {
        const current = pending.current
        if (!current || current.pointerId !== event.pointerId) return
        const state: Drag<T> = {
          payload: current.payload,
          x: event.clientX,
          y: event.clientY,
          offsetX: current.offsetX,
          offsetY: current.offsetY,
          width: current.width,
          height: current.height,
        }
        if (!current.active) {
          const distance = Math.hypot(event.clientX - current.startX, event.clientY - current.startY)
          if (distance < THRESHOLD) return
          current.active = true
          current.element.setPointerCapture(event.pointerId)
          latest.current.onStart?.(state)
        }
        event.preventDefault()
        current.last = state
        setDrag(state)
        latest.current.onMove?.(state)
      },
      onPointerUp(event: ReactPointerEvent<Element>) {
        const current = pending.current
        if (!current || current.pointerId !== event.pointerId) return
        pending.current = null
        if (current.active && current.last) {
          suppressClick.current = true
          setDrag(null)
          latest.current.onDrop({ ...current.last, x: event.clientX, y: event.clientY })
        }
      },
      onPointerCancel(event: ReactPointerEvent<Element>) {
        const current = pending.current
        if (!current || current.pointerId !== event.pointerId) return
        pending.current = null
        if (current.active) {
          setDrag(null)
          latest.current.onCancel?.()
        }
      },
      onClickCapture(event: ReactMouseEvent<Element>) {
        if (!suppressClick.current) return
        suppressClick.current = false
        event.preventDefault()
        event.stopPropagation()
      },
    }
  }

  return { drag, bind }
}
