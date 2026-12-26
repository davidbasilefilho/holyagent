"use client"

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type FocusEvent as ReactFocusEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { DAY_END, DAY_START, SNAP_MIN } from "./data"
import { prefersReducedMotion } from "./hooks"
import { DRAG_INSTRUCTIONS_ID, type TideApi, useTide } from "./store"
import { clamp, findFreeSlot, formatSpan, minuteOfDay, snapStart } from "./time"
import type { Task } from "./types"

/**
 * Drag tasks onto the timeline with a pointer, or pick them up and move them
 * with the keyboard. Each vision maps pointer positions to times with
 * `resolveTarget`, so the same hook drives vertical, horizontal, radial and
 * gap-based timelines.
 *
 * Markup contract:
 * - spread `getHandleProps(task)` on a `<button>` (the grip); it must not have its own onClick
 * - optionally spread `getCardPointerProps(task)` on the whole card, so a mouse can drag it anywhere
 * - render a ghost while `drag?.mode === "pointer"` and attach `ghostRef` to it: the hook moves
 *   it with `transform: translate3d(x, y, 0)` at the pointer, so give it `position: fixed; left: 0; top: 0`
 * - render a preview of the drop at `drag.target.minute` with a `data-drag-preview` attribute
 */

export type DropTarget =
  | { readonly kind: "timeline"; readonly minute: number }
  | { readonly kind: "tray" }
  | null

export interface DragSession {
  readonly taskId: string
  readonly mode: "pointer" | "keyboard"
  /** Where the task would land now; timeline minutes are already snapped and clamped. */
  readonly target: DropTarget
}

export interface ScheduleDragOptions {
  /**
   * Maps a pointer position (client coordinates) to a drop target, with the
   * raw minute under the pointer. The hook snaps it and keeps the task inside the day.
   */
  resolveTarget(x: number, y: number, task: Task): DropTarget
  /** The element to scroll while a pointer drags near its edges. */
  getScrollContainer?: () => HTMLElement | null
}

export interface HandleProps {
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
  readonly onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void
  readonly onBlur: (event: ReactFocusEvent<HTMLElement>) => void
  readonly "aria-describedby": string
  readonly "aria-pressed": boolean
  readonly "data-drag-handle": string
}

export interface CardPointerProps {
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
}

export interface ScheduleDrag {
  readonly drag: DragSession | null
  readonly getHandleProps: (task: Task) => HandleProps
  readonly getCardPointerProps: (task: Task) => CardPointerProps
  readonly ghostRef: (element: HTMLElement | null) => void
  /** Ends a drag without moving anything. */
  readonly cancel: () => void
  /** Picks a task up for keyboard moving, as Space on its handle does. */
  readonly pickUp: (task: Task) => void
}

const THRESHOLD = 5
const EDGE = 56
const INTERACTIVE = "button, a, input, textarea, select, label, [role='checkbox'], [role='menuitem'], [data-no-drag]"

function focusHandle(id: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const handle = document.querySelector<HTMLElement>(`[data-drag-handle="${CSS.escape(id)}"]`)
      if (handle && document.activeElement !== handle) handle.focus()
    }),
  )
}

function revealPreview() {
  requestAnimationFrame(() => {
    document.querySelector("[data-drag-preview]")?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    })
  })
}

function sameTarget(a: DropTarget, b: DropTarget): boolean {
  if (a === null || b === null) return a === b
  if (a.kind !== b.kind) return false
  return a.kind === "tray" || (b.kind === "timeline" && a.minute === b.minute)
}

export function useScheduleDrag(options: ScheduleDragOptions): ScheduleDrag {
  const tide = useTide()
  const [drag, setDrag] = useState<DragSession | null>(null)
  const dragRef = useRef<DragSession | null>(null)
  const tideRef = useRef<TideApi>(tide)
  const optionsRef = useRef(options)
  const ghost = useRef<HTMLElement | null>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const cleanup = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    tideRef.current = tide
    optionsRef.current = options
  })

  useEffect(() => () => cleanup.current?.(), [])

  const update = useCallback((next: DragSession | null) => {
    const prev = dragRef.current
    if (
      prev &&
      next &&
      prev.taskId === next.taskId &&
      prev.mode === next.mode &&
      sameTarget(prev.target, next.target)
    ) {
      return
    }
    dragRef.current = next
    setDrag(next)
  }, [])

  const placeGhost = useCallback(() => {
    if (ghost.current) {
      ghost.current.style.transform = `translate3d(${pointer.current.x}px, ${pointer.current.y}px, 0)`
    }
  }, [])

  const ghostRef = useCallback(
    (element: HTMLElement | null) => {
      ghost.current = element
      placeGhost()
    },
    [placeGhost],
  )

  const cancel = useCallback(() => {
    const session = dragRef.current
    cleanup.current?.()
    cleanup.current = null
    if (session) {
      update(null)
      tideRef.current.announce("Move cancelled.")
      if (session.mode === "keyboard") focusHandle(session.taskId)
    }
  }, [update])

  const drop = useCallback(
    (session: DragSession) => {
      const api = tideRef.current
      const task = api.getTask(session.taskId)
      update(null)
      if (!task) return
      const target = session.target
      if (target?.kind === "timeline") {
        api.scheduleTask(task.id, target.minute)
        api.announce(`${task.title} scheduled for ${formatSpan(target.minute, target.minute + task.durationMin)}.`)
      } else if (target?.kind === "tray" && task.startMin !== null) {
        api.unscheduleTask(task.id)
        api.announce(`${task.title} moved back to unscheduled.`)
      } else {
        api.announce("Move cancelled.")
      }
      if (session.mode === "keyboard") focusHandle(task.id)
    },
    [update],
  )

  const startPointer = useCallback(
    (event: ReactPointerEvent<HTMLElement>, task: Task) => {
      if (event.button !== 0 || dragRef.current) return
      const origin = { x: event.clientX, y: event.clientY }
      const pointerId = event.pointerId
      let active = false
      let grabOffset = 0
      let frame = 0

      const resolve = (): DropTarget => {
        const current = tideRef.current.getTask(task.id) ?? task
        const raw = optionsRef.current.resolveTarget(pointer.current.x, pointer.current.y, current)
        if (raw?.kind !== "timeline") return raw
        return { kind: "timeline", minute: snapStart(raw.minute - grabOffset, current.durationMin) }
      }

      const autoScroll = () => {
        frame = 0
        if (!active) return
        const { x, y } = pointer.current
        const speed = (distance: number) => Math.ceil(((EDGE - distance) / EDGE) * 14)
        let moved = false
        const container = optionsRef.current.getScrollContainer?.()
        if (container) {
          // Only the part of the container that is on screen counts as its edge.
          const box = container.getBoundingClientRect()
          const rect = {
            top: Math.max(0, box.top),
            bottom: Math.min(window.innerHeight, box.bottom),
            left: Math.max(0, box.left),
            right: Math.min(window.innerWidth, box.right),
          }
          let dx = 0
          let dy = 0
          if (container.scrollHeight > container.clientHeight && x >= rect.left && x <= rect.right) {
            if (y < rect.top + EDGE && container.scrollTop > 0) dy = -speed(Math.max(0, y - rect.top))
            else if (
              y > rect.bottom - EDGE &&
              container.scrollTop + container.clientHeight < container.scrollHeight
            )
              dy = speed(Math.max(0, rect.bottom - y))
          }
          if (container.scrollWidth > container.clientWidth && y >= rect.top && y <= rect.bottom) {
            if (x < rect.left + EDGE && container.scrollLeft > 0) dx = -speed(Math.max(0, x - rect.left))
            else if (
              x > rect.right - EDGE &&
              container.scrollLeft + container.clientWidth < container.scrollWidth
            )
              dx = speed(Math.max(0, rect.right - x))
          }
          if (dx || dy) {
            container.scrollBy(dx, dy)
            moved = true
          }
        }
        // The page itself scrolls near the top and bottom of the viewport, so a
        // drag can reach a timeline that is off screen (as on phones).
        const page = document.scrollingElement ?? document.documentElement
        if (!moved && page.scrollHeight > window.innerHeight) {
          let dy = 0
          if (y < EDGE && page.scrollTop > 0) dy = -speed(Math.max(0, y))
          else if (y > window.innerHeight - EDGE && page.scrollTop + window.innerHeight < page.scrollHeight)
            dy = speed(Math.max(0, window.innerHeight - y))
          if (dy) {
            window.scrollBy(0, dy)
            moved = true
          }
        }
        if (moved) {
          const session = dragRef.current
          if (session) update({ ...session, target: resolve() })
          frame = requestAnimationFrame(autoScroll)
        }
      }

      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return
        pointer.current = { x: e.clientX, y: e.clientY }
        if (!active) {
          if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < THRESHOLD) return
          active = true
          const current = tideRef.current.getTask(task.id) ?? task
          if (current.startMin !== null) {
            const at = optionsRef.current.resolveTarget(origin.x, origin.y, current)
            if (at?.kind === "timeline") {
              grabOffset = clamp(at.minute - current.startMin, 0, current.durationMin)
            }
          }
          document.body.style.cursor = "grabbing"
          document.body.style.userSelect = "none"
          document.body.style.setProperty("-webkit-user-select", "none")
        }
        e.preventDefault()
        placeGhost()
        update({ taskId: task.id, mode: "pointer", target: resolve() })
        if (!frame) frame = requestAnimationFrame(autoScroll)
      }

      const finish = (commit: boolean) => {
        const session = dragRef.current
        stop()
        if (!active) return
        // Swallow the click that follows the drag.
        const swallow = (e: MouseEvent) => {
          e.preventDefault()
          e.stopPropagation()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
        if (session && commit) drop(session)
        else if (session) {
          update(null)
        }
      }

      const onUp = (e: PointerEvent) => {
        if (e.pointerId === pointerId) finish(true)
      }
      const onCancel = (e: PointerEvent) => {
        if (e.pointerId === pointerId) finish(false)
      }
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape" && active) {
          e.preventDefault()
          e.stopPropagation()
          finish(false)
          tideRef.current.announce("Move cancelled.")
        }
      }

      const stop = () => {
        window.removeEventListener("pointermove", onMove)
        window.removeEventListener("pointerup", onUp)
        window.removeEventListener("pointercancel", onCancel)
        window.removeEventListener("keydown", onKey, true)
        if (frame) cancelAnimationFrame(frame)
        frame = 0
        document.body.style.cursor = ""
        document.body.style.userSelect = ""
        document.body.style.removeProperty("-webkit-user-select")
        cleanup.current = null
      }

      cleanup.current?.()
      cleanup.current = () => {
        stop()
        if (active) update(null)
      }
      pointer.current = origin
      window.addEventListener("pointermove", onMove, { passive: false })
      window.addEventListener("pointerup", onUp)
      window.addEventListener("pointercancel", onCancel)
      window.addEventListener("keydown", onKey, true)
    },
    [drop, placeGhost, update],
  )

  const pickUp = useCallback(
    (task: Task) => {
      const api = tideRef.current
      const current = api.getTask(task.id) ?? task
      const minute =
        current.startMin ??
        findFreeSlot(api.tasks, current.durationMin, Math.max(DAY_START, minuteOfDay(Date.now())), current.id)
      update({ taskId: current.id, mode: "keyboard", target: { kind: "timeline", minute } })
      api.announce(
        `Picked up ${current.title}, ${formatSpan(minute, minute + current.durationMin)}. Arrow keys move it, Enter drops it, Escape cancels.`,
      )
      revealPreview()
    },
    [update],
  )

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>, task: Task) => {
      const session = dragRef.current
      const picked = session?.mode === "keyboard" && session.taskId === task.id
      if (!picked) {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
          event.preventDefault()
          pickUp(task)
        }
        return
      }
      const current = tideRef.current.getTask(task.id) ?? task
      const minute = session.target?.kind === "timeline" ? session.target.minute : DAY_START
      let next: number | null = null
      switch (event.key) {
        case "ArrowUp":
        case "ArrowLeft":
          next = minute - (event.shiftKey ? 60 : SNAP_MIN)
          break
        case "ArrowDown":
        case "ArrowRight":
          next = minute + (event.shiftKey ? 60 : SNAP_MIN)
          break
        case "PageUp":
          next = minute - 60
          break
        case "PageDown":
          next = minute + 60
          break
        case "Home":
          next = DAY_START
          break
        case "End":
          next = DAY_END - current.durationMin
          break
        case " ":
        case "Enter":
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) drop(session)
          return
        case "Escape":
          event.preventDefault()
          event.stopPropagation()
          cancel()
          return
        default:
          return
      }
      event.preventDefault()
      event.stopPropagation()
      const snapped = snapStart(next, current.durationMin)
      update({ ...session, target: { kind: "timeline", minute: snapped } })
      tideRef.current.announce(formatSpan(snapped, snapped + current.durationMin))
      revealPreview()
    },
    [cancel, drop, pickUp, update],
  )

  const onBlur = useCallback(
    (task: Task) => {
      const session = dragRef.current
      if (session?.mode === "keyboard" && session.taskId === task.id) {
        update(null)
        tideRef.current.announce("Move cancelled.")
      }
    },
    [update],
  )

  const getHandleProps = useCallback(
    (task: Task): HandleProps => ({
      onPointerDown: (event) => {
        event.stopPropagation()
        startPointer(event, task)
      },
      onKeyDown: (event) => onKeyDown(event, task),
      onBlur: () => onBlur(task),
      "aria-describedby": DRAG_INSTRUCTIONS_ID,
      "aria-pressed": drag?.mode === "keyboard" && drag.taskId === task.id,
      "data-drag-handle": task.id,
    }),
    [drag, onBlur, onKeyDown, startPointer],
  )

  const getCardPointerProps = useCallback(
    (task: Task): CardPointerProps => ({
      onPointerDown: (event) => {
        if (event.pointerType === "touch") return
        const target = event.target as Element
        const interactive = target.closest(INTERACTIVE)
        if (interactive && interactive !== event.currentTarget) return
        startPointer(event, task)
      },
    }),
    [startPointer],
  )

  return { drag, getHandleProps, getCardPointerProps, ghostRef, cancel, pickUp }
}
