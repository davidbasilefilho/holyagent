"use client"

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type MouseEvent } from "react"

import { SNAP_MINUTES } from "./data"
import { useTide } from "./store"
import { formatClock, formatSpan, type TimelineWindow } from "./time"
import type { Task } from "./types"

/** Where a task would land if dropped now. */
export interface DragPreview {
  readonly taskId: string
  readonly task: Task
  readonly mode: "pointer" | "keyboard"
  /** The snapped start minute under the pointer or chosen with the keyboard, or `null` off the timeline. */
  readonly start: number | null
  /** Whether the pointer is over an element marked `data-tide-dropzone="unscheduled"`. */
  readonly overUnscheduled: boolean
}

export interface ScheduleDragOptions {
  /**
   * The minute of the day under a viewport point, or `null` when the point is off the timeline. The hook
   * snaps it, keeps the grab offset of a block picked up from the timeline, and clamps it to the window.
   */
  readonly pointToMinute: (x: number, y: number) => number | null
  /** The window the timeline shows; drops are clamped to it. */
  readonly window: TimelineWindow
  /** Where the keyboard starts an unscheduled task. Defaults to the next quarter hour after now. */
  readonly defaultStart?: () => number
  /** A scroll container to auto-scroll near its edges while dragging. The page itself always auto-scrolls. */
  readonly scrollContainer?: () => HTMLElement | null
  /** Called after a drop with the task and where it went (`null` = taken off the timeline). */
  readonly onDrop?: (task: Task, start: number | null) => void
}

export interface HandleProps {
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  readonly onBlur: () => void
  readonly onClick: (event: MouseEvent<HTMLElement>) => void
  readonly "data-tide-handle": string
  readonly "aria-describedby": string
}

export interface ScheduleDrag {
  /** Where the dragged task would land, while a drag (pointer or keyboard) is in progress. */
  readonly preview: DragPreview | null
  /** Props for the element that picks a task up: spread onto a `<button>` with `touch-action: none`. */
  handleProps(task: Task): HandleProps
  /**
   * A ref for the floating copy of the task that follows the pointer. Render it with `position: fixed;
   * left: 0; top: 0; pointer-events: none` while `preview?.mode === "pointer"`; the hook moves it with
   * `transform` without re-rendering.
   */
  readonly ghostRef: (element: HTMLElement | null) => void
  /** The id of the visually hidden instructions; render `<DragInstructions id={…} />` once. */
  readonly instructionsId: string
  /** The latest message for screen readers; render it in `<LiveRegion message={…} />`. */
  readonly announcement: string
}

const DRAG_THRESHOLD = 4
const EDGE = 56

function snap(minute: number) {
  return Math.round(minute / SNAP_MINUTES) * SNAP_MINUTES
}

function clampStart(start: number, duration: number, window: TimelineWindow) {
  return Math.min(Math.max(start, window.start), Math.max(window.start, window.end - duration))
}

interface PointerSession {
  readonly task: Task
  readonly pointerId: number
  readonly originX: number
  readonly originY: number
  /** Pointer position relative to the handle's box, so the ghost keeps its grip point. */
  readonly grabX: number
  readonly grabY: number
  /** Minutes between the pointer and the task's start when it was picked up from the timeline. */
  offsetMinutes: number
  dragging: boolean
  x: number
  y: number
  readonly element: HTMLElement
  /** The listeners added for this press, kept so the same functions are removed. */
  readonly listeners: {
    readonly move: (event: globalThis.PointerEvent) => void
    readonly up: (event: globalThis.PointerEvent) => void
    readonly cancel: () => void
  }
}

/**
 * Drag-and-drop scheduling onto a timeline of any shape, with a pointer and with the keyboard.
 *
 * Pointer: press on a handle and move past a few pixels to pick the task up; release over the timeline to
 * schedule it, over a `data-tide-dropzone="unscheduled"` element to unschedule it, anywhere else to cancel.
 *
 * Keyboard: Enter or Space on a handle picks the task up; arrow keys move it by 15 minutes (with Shift or
 * Page Up/Down by an hour), Home/End go to the ends of the day, Enter or Space drops, Delete or Backspace
 * takes it off the timeline, Escape cancels. Focus returns to the task's handle after a drop.
 */
export function useScheduleDrag(options: ScheduleDragOptions): ScheduleDrag {
  const { actions } = useTide()
  const [preview, setPreview] = useState<DragPreview | null>(null)
  const [announcement, setAnnouncement] = useState("")
  const instructionsId = useId()
  const session = useRef<PointerSession | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const suppressClick = useRef(false)
  const frame = useRef<number | null>(null)
  const optionsRef = useRef(options)
  const previewRef = useRef<DragPreview | null>(null)

  useEffect(() => {
    optionsRef.current = options
  })

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      document.documentElement.removeAttribute("data-tide-dragging")
    },
    [],
  )

  const announce = (message: string) => {
    // Re-announce identical messages by toggling a trailing no-break space.
    setAnnouncement((previous) => (previous === message ? `${message} ` : message))
  }

  const update = (next: DragPreview | null) => {
    const previous = previewRef.current
    previewRef.current = next
    if (
      previous === null ||
      next === null ||
      previous.start !== next.start ||
      previous.overUnscheduled !== next.overUnscheduled ||
      previous.taskId !== next.taskId ||
      previous.mode !== next.mode
    ) {
      setPreview(next)
    }
  }

  const placeGhost = () => {
    const current = session.current
    const element = ghost.current
    if (current === null || element === null) return
    element.style.transform = `translate3d(${current.x - current.grabX}px, ${current.y - current.grabY}px, 0)`
  }

  const ghostRef = (element: HTMLElement | null) => {
    ghost.current = element
    placeGhost()
  }

  const startAt = (current: PointerSession): number | null => {
    const { pointToMinute, window } = optionsRef.current
    const minute = pointToMinute(current.x, current.y)
    if (minute === null) return null
    return clampStart(snap(minute - current.offsetMinutes), current.task.duration, window)
  }

  const overUnscheduled = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest('[data-tide-dropzone="unscheduled"]') != null

  const refresh = () => {
    const current = session.current
    if (current === null || !current.dragging) return
    placeGhost()
    update({
      taskId: current.task.id,
      task: current.task,
      mode: "pointer",
      start: startAt(current),
      overUnscheduled: overUnscheduled(current.x, current.y),
    })
  }

  const autoScroll = () => {
    frame.current = null
    const current = session.current
    if (current === null || !current.dragging) return
    let scrolled = false
    const speed = (distance: number) => Math.ceil(((EDGE - distance) / EDGE) * 14)
    if (current.y < EDGE) {
      window.scrollBy(0, -speed(current.y))
      scrolled = true
    } else if (current.y > window.innerHeight - EDGE) {
      window.scrollBy(0, speed(window.innerHeight - current.y))
      scrolled = true
    }
    const container = optionsRef.current.scrollContainer?.()
    if (container) {
      const rect = container.getBoundingClientRect()
      if (current.y >= rect.top && current.y <= rect.bottom) {
        if (current.x < rect.left + EDGE && container.scrollLeft > 0) {
          container.scrollLeft -= speed(current.x - rect.left)
          scrolled = true
        } else if (current.x > rect.right - EDGE) {
          container.scrollLeft += speed(rect.right - current.x)
          scrolled = true
        }
      }
      if (current.x >= rect.left && current.x <= rect.right) {
        if (current.y < rect.top + EDGE && container.scrollTop > 0) {
          container.scrollTop -= speed(current.y - rect.top)
          scrolled = true
        } else if (current.y > rect.bottom - EDGE) {
          container.scrollTop += speed(rect.bottom - current.y)
          scrolled = true
        }
      }
    }
    if (scrolled) refresh()
    frame.current = requestAnimationFrame(autoScroll)
  }

  const endPointer = (commit: boolean) => {
    const current = session.current
    if (current === null) return
    session.current = null
    current.element.removeEventListener("pointermove", current.listeners.move)
    current.element.removeEventListener("pointerup", current.listeners.up)
    current.element.removeEventListener("pointercancel", current.listeners.cancel)
    if (current.element.hasPointerCapture(current.pointerId)) current.element.releasePointerCapture(current.pointerId)
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current)
      frame.current = null
    }
    document.documentElement.removeAttribute("data-tide-dragging")
    if (!current.dragging) return
    suppressClick.current = true
    setTimeout(() => {
      suppressClick.current = false
    }, 0)
    const last = previewRef.current
    update(null)
    if (!commit || last === null) return
    const { task } = current
    if (last.overUnscheduled) {
      if (task.start !== null) {
        actions.schedule(task.id, null)
        announce(`${task.title} moved back to unscheduled.`)
        optionsRef.current.onDrop?.(task, null)
      }
    } else if (last.start !== null) {
      actions.schedule(task.id, last.start)
      announce(`${task.title} scheduled ${formatSpan(last.start, task.duration)}.`)
      optionsRef.current.onDrop?.(task, last.start)
    }
  }

  function onPointerMove(event: globalThis.PointerEvent) {
    const current = session.current
    if (current === null || event.pointerId !== current.pointerId) return
    current.x = event.clientX
    current.y = event.clientY
    if (!current.dragging) {
      if (Math.hypot(current.x - current.originX, current.y - current.originY) < DRAG_THRESHOLD) return
      current.dragging = true
      document.documentElement.setAttribute("data-tide-dragging", "")
      // Keep the grab point when a block is picked up from the timeline itself.
      const minute = optionsRef.current.pointToMinute(current.originX, current.originY)
      current.offsetMinutes = current.task.start !== null && minute !== null ? minute - current.task.start : 0
      if (frame.current === null) frame.current = requestAnimationFrame(autoScroll)
    }
    event.preventDefault()
    refresh()
  }

  function onPointerUp(event: globalThis.PointerEvent) {
    if (session.current?.pointerId !== event.pointerId) return
    endPointer(true)
  }

  function onPointerCancel() {
    endPointer(false)
  }

  const defaultStart = (task: Task): number => {
    const { window, defaultStart: custom } = optionsRef.current
    if (task.start !== null) return clampStart(task.start, task.duration, window)
    if (custom) return clampStart(snap(custom()), task.duration, window)
    const now = new Date()
    const minute = Math.ceil((now.getHours() * 60 + now.getMinutes()) / SNAP_MINUTES) * SNAP_MINUTES
    return clampStart(minute, task.duration, window)
  }

  const handleProps = (task: Task): HandleProps => ({
    "data-tide-handle": task.id,
    "aria-describedby": instructionsId,
    onPointerDown(event) {
      if (event.button !== 0 || session.current !== null) return
      if (previewRef.current?.mode === "keyboard") update(null)
      const element = event.currentTarget
      const rect = element.getBoundingClientRect()
      session.current = {
        task,
        pointerId: event.pointerId,
        originX: event.clientX,
        originY: event.clientY,
        grabX: event.clientX - rect.left,
        grabY: event.clientY - rect.top,
        offsetMinutes: 0,
        dragging: false,
        x: event.clientX,
        y: event.clientY,
        element,
        listeners: { move: onPointerMove, up: onPointerUp, cancel: onPointerCancel },
      }
      element.setPointerCapture(event.pointerId)
      element.addEventListener("pointermove", onPointerMove)
      element.addEventListener("pointerup", onPointerUp)
      element.addEventListener("pointercancel", onPointerCancel)
    },
    onClick(event) {
      if (suppressClick.current) {
        event.preventDefault()
        event.stopPropagation()
      }
    },
    onBlur() {
      if (previewRef.current?.mode === "keyboard" && previewRef.current.taskId === task.id) {
        update(null)
        announce(`Move cancelled. ${task.title} stays where it was.`)
      }
    },
    onKeyDown(event) {
      const active = previewRef.current
      const { window } = optionsRef.current
      const isActive = active?.mode === "keyboard" && active.taskId === task.id
      if (!isActive) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          const start = defaultStart(task)
          update({ taskId: task.id, task, mode: "keyboard", start, overUnscheduled: false })
          announce(
            `Picked up ${task.title}, ${formatSpan(start, task.duration)}. Arrow keys move it by 15 minutes, ` +
              `Shift with arrows by an hour. Enter to drop, Escape to cancel` +
              (task.start !== null ? ", Delete to unschedule." : "."),
          )
        }
        return
      }
      const current = active.start ?? defaultStart(task)
      let next: number | null = null
      switch (event.key) {
        case "ArrowUp":
        case "ArrowLeft":
          next = current - (event.shiftKey ? 60 : SNAP_MINUTES)
          break
        case "ArrowDown":
        case "ArrowRight":
          next = current + (event.shiftKey ? 60 : SNAP_MINUTES)
          break
        case "PageUp":
          next = current - 60
          break
        case "PageDown":
          next = current + 60
          break
        case "Home":
          next = window.start
          break
        case "End":
          next = window.end - task.duration
          break
        case "Enter":
        case " ": {
          event.preventDefault()
          update(null)
          actions.schedule(task.id, current)
          announce(`${task.title} scheduled ${formatSpan(current, task.duration)}.`)
          optionsRef.current.onDrop?.(task, current)
          refocus(task.id)
          return
        }
        case "Delete":
        case "Backspace": {
          event.preventDefault()
          update(null)
          if (task.start !== null) {
            actions.schedule(task.id, null)
            announce(`${task.title} moved back to unscheduled.`)
            optionsRef.current.onDrop?.(task, null)
            refocus(task.id)
          } else {
            announce(`Move cancelled.`)
          }
          return
        }
        case "Escape":
          event.preventDefault()
          event.stopPropagation()
          update(null)
          announce(`Move cancelled. ${task.title} stays where it was.`)
          return
        default:
          return
      }
      event.preventDefault()
      const clamped = clampStart(next, task.duration, window)
      update({ ...active, start: clamped })
      announce(`${formatClock(clamped)} to ${formatClock(clamped + task.duration)}`)
    },
  })

  return { preview, handleProps, ghostRef, instructionsId, announcement }
}

/** Puts focus back on a task's handle once React has rendered it in its new place. */
function refocus(taskId: string) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const handle = document.querySelector<HTMLElement>(`[data-tide-handle="${CSS.escape(taskId)}"]`)
      handle?.focus({ preventScroll: false })
    })
  })
}

/** The visually hidden instructions that drag handles point to with `aria-describedby`. */
export function DragInstructions({ id }: { readonly id: string }) {
  return (
    <span id={id} hidden>
      Press Enter to pick the task up, use the arrow keys to choose a time, then press Enter to drop it.
    </span>
  )
}

/** A polite live region for announcements; render it once per page. */
export function LiveRegion({ message }: { readonly message: string }) {
  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </div>
  )
}
