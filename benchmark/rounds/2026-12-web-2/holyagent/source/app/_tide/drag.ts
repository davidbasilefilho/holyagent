"use client"

/**
 * Drag mechanics the visions share, so each can spend its effort on how dragging looks:
 * a pointer drag that reports where a task would land, and a keyboard placement mode
 * that moves a task along the timeline with the arrow keys.
 */

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"

import { DAY_END_MIN, DAY_START_MIN, SNAP_MIN } from "./data"
import { clamp } from "./time"

/** A pointer drag in progress. */
export interface PointerDrag {
  readonly taskId: string
  /** The pointer in viewport coordinates. */
  readonly x: number
  readonly y: number
  /** Where the pointer grabbed the element, relative to the element's top left corner. */
  readonly grabX: number
  readonly grabY: number
  /** The grabbed element's size when the drag started, for drawing a matching ghost. */
  readonly width: number
  readonly height: number
  /** The start minute the task would get if dropped now, or null when not over the timeline. */
  readonly minute: number | null
}

export interface PointerDragOptions {
  /**
   * Maps a viewport point to the start minute the task would get there, or null when the
   * point is not over the timeline. `grabY`/`grabX` let a vertical or horizontal timeline
   * place the task by its top or left edge rather than by the pointer.
   */
  readonly resolve: (drag: Omit<PointerDrag, "minute">) => number | null
  /** Called on release with the resolved minute (null when released off the timeline). */
  readonly onDrop: (taskId: string, minute: number | null) => void
  /** Pixels the pointer must travel before a press becomes a drag. Defaults to 4. */
  readonly threshold?: number
}

/**
 * Pointer dragging. Spread `dragHandleProps(taskId)` on the element to grab; give that
 * element `touch-action: none` so touch drags are not taken over by scrolling. Escape
 * cancels a drag; a click that follows a real drag is swallowed.
 */
export function usePointerDrag(options: PointerDragOptions): {
  readonly drag: PointerDrag | null
  readonly dragHandleProps: (taskId: string) => {
    readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  }
} {
  const [drag, setDrag] = useState<PointerDrag | null>(null)
  const optionsRef = useRef(options)
  useEffect(() => {
    optionsRef.current = options
  })

  const dragHandleProps = (taskId: string) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !event.isPrimary) return
      const element = event.currentTarget
      const rect = element.getBoundingClientRect()
      const originX = event.clientX
      const originY = event.clientY
      const base = {
        taskId,
        grabX: originX - rect.left,
        grabY: originY - rect.top,
        width: rect.width,
        height: rect.height,
      }
      const threshold = optionsRef.current.threshold ?? 4
      const pointerId = event.pointerId
      let active = false
      let last: PointerDrag | null = null

      const update = (x: number, y: number) => {
        const partial = { ...base, x, y }
        last = { ...partial, minute: optionsRef.current.resolve(partial) }
        setDrag(last)
      }
      const onMove = (move: PointerEvent) => {
        if (move.pointerId !== pointerId) return
        if (!active) {
          if (Math.hypot(move.clientX - originX, move.clientY - originY) < threshold) return
          active = true
          try {
            element.setPointerCapture(pointerId)
          } catch {
            // The pointer may already be gone; the window listeners still track it.
          }
        }
        move.preventDefault()
        update(move.clientX, move.clientY)
      }
      const cleanup = () => {
        window.removeEventListener("pointermove", onMove)
        window.removeEventListener("pointerup", onUp)
        window.removeEventListener("pointercancel", onCancel)
        window.removeEventListener("keydown", onKey, true)
        setDrag(null)
      }
      const swallowNextClick = () => {
        const swallow = (click: MouseEvent) => {
          click.stopPropagation()
          click.preventDefault()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        // If no click follows (the release landed elsewhere), drop the listener soon after.
        setTimeout(() => window.removeEventListener("click", swallow, true), 0)
      }
      const onUp = (up: PointerEvent) => {
        if (up.pointerId !== pointerId) return
        const wasActive = active
        const dropped: PointerDrag | null = last
        cleanup()
        if (wasActive && dropped !== null) {
          swallowNextClick()
          optionsRef.current.onDrop(taskId, (dropped as PointerDrag).minute)
        }
      }
      const onCancel = (cancel: PointerEvent) => {
        if (cancel.pointerId === pointerId) cleanup()
      }
      const onKey = (key: KeyboardEvent) => {
        if (key.key === "Escape" && active) {
          key.preventDefault()
          key.stopPropagation()
          cleanup()
        }
      }
      window.addEventListener("pointermove", onMove, { passive: false })
      window.addEventListener("pointerup", onUp)
      window.addEventListener("pointercancel", onCancel)
      window.addEventListener("keydown", onKey, true)
    },
  })

  return { drag, dragHandleProps }
}

/** A task being placed with the keyboard. */
export interface KeyboardPlacement {
  readonly taskId: string
  readonly minute: number
}

export interface KeyboardPlacementOptions {
  /** The planned length of a task, so it stays inside the day. */
  readonly durationOf: (taskId: string) => number
  /** Called when the person confirms the placement. */
  readonly onCommit: (taskId: string, minute: number) => void
  /** Called with a sentence for a live region at each step. */
  readonly announce: (message: string) => void
  /** Describes a candidate placement for the live region, e.g. "Standup, 09:30 to 09:45". */
  readonly describe: (taskId: string, minute: number) => string
  readonly dayStart?: number
  readonly dayEnd?: number
  readonly step?: number
}

/**
 * The keyboard alternative to dragging. Call `begin(taskId, minute)` from a "move" or
 * "schedule" button, then route that button's (or the focused element's) key presses to
 * `onKeyDown`: arrows move by the snap step, Page Up/Down by an hour, Home/End to the
 * ends of the day, Enter or Space confirm and Escape cancels.
 */
export function useKeyboardPlacement(options: KeyboardPlacementOptions): {
  readonly placement: KeyboardPlacement | null
  readonly begin: (taskId: string, minute: number) => void
  readonly cancel: () => void
  readonly onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => boolean
} {
  const [placement, setPlacement] = useState<KeyboardPlacement | null>(null)
  const dayStart = options.dayStart ?? DAY_START_MIN
  const dayEnd = options.dayEnd ?? DAY_END_MIN
  const step = options.step ?? SNAP_MIN

  const bounded = (taskId: string, minute: number) =>
    clamp(
      Math.round(minute / step) * step,
      dayStart,
      Math.max(dayStart, dayEnd - options.durationOf(taskId)),
    )

  const begin = (taskId: string, minute: number) => {
    const start = bounded(taskId, minute)
    setPlacement({ taskId, minute: start })
    options.announce(
      `Moving ${options.describe(taskId, start)}. Use the arrow keys to change the time, Page Up or Page Down for an hour, Enter to place, Escape to cancel.`,
    )
  }

  const cancel = () => {
    if (placement === null) return
    setPlacement(null)
    options.announce("Move cancelled.")
  }

  /** Handles a key while placing; returns true when it used the key. */
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>): boolean => {
    if (placement === null) return false
    const { taskId, minute } = placement
    let next: number | null = null
    switch (event.key) {
      case "ArrowUp":
      case "ArrowLeft":
        next = minute - step
        break
      case "ArrowDown":
      case "ArrowRight":
        next = minute + step
        break
      case "PageUp":
        next = minute - 60
        break
      case "PageDown":
        next = minute + 60
        break
      case "Home":
        next = dayStart
        break
      case "End":
        next = dayEnd
        break
      case "Enter":
      case " ": {
        event.preventDefault()
        setPlacement(null)
        options.onCommit(taskId, minute)
        options.announce(`Placed ${options.describe(taskId, minute)}.`)
        return true
      }
      case "Escape":
      case "Tab": {
        if (event.key === "Escape") event.preventDefault()
        cancel()
        return event.key === "Escape"
      }
      default:
        return false
    }
    event.preventDefault()
    const start = bounded(taskId, next)
    setPlacement({ taskId, minute: start })
    options.announce(options.describe(taskId, start))
    return true
  }

  return { placement, begin, cancel, onKeyDown }
}

/**
 * A message for a polite live region. Rendering `message` inside an element with
 * `aria-live="polite"` makes screen readers speak each call to `announce`, repeated
 * messages included.
 */
export function useAnnouncer(): {
  readonly message: string
  readonly announce: (message: string) => void
} {
  const [state, setState] = useState({ message: "", flip: false })
  const announce = (message: string) =>
    setState((previous) => ({
      // A trailing no-break space makes a repeated message differ, so it is spoken again.
      message: previous.flip ? message : `${message} `,
      flip: !previous.flip,
    }))
  return { message: state.message, announce }
}
