"use client"

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import { MINUTES_IN_DAY, SNAP, type Task } from "./data"
import { formatClock, snapMinute } from "./time"

/**
 * Dragging a task onto the timeline, with a pointer or with the keyboard.
 *
 * The hook knows nothing about how a vision draws its timeline: the vision tells it how to turn a
 * pointer position into a minute of the day (`pointToMinute`), and draws `placement` as a preview.
 * Pointer and keyboard both produce the same `placement`, so one preview serves both.
 */

export interface Placement {
  readonly taskId: string
  /** Where the task would start, snapped, in minutes since midnight. */
  readonly minute: number
  readonly duration: number
  readonly mode: "pointer" | "keyboard"
  /** For pointer drags: whether the pointer is over the timeline (a drop would land). */
  readonly overTimeline: boolean
}

export interface PlacementOptions {
  readonly tasks: readonly Task[]
  /**
   * The minute of the day under a point on screen, unsnapped, or `null` when the point is not over
   * the timeline. Read layout from refs here; it runs in event handlers, never while rendering.
   */
  readonly pointToMinute: (clientX: number, clientY: number) => number | null
  /** Called when a placement is committed. */
  readonly onPlace: (taskId: string, minute: number) => void
  /** Called with a sentence to read out to screen readers. */
  readonly announce?: (message: string) => void
  /** Where a keyboard placement starts for a task that is not on the timeline yet. */
  readonly suggestStart?: (task: Task) => number
  /** A scrolling element to scroll when a pointer drag nears its edges. */
  readonly scrollContainer?: RefObject<HTMLElement | null>
  /** Snap step in minutes. Defaults to 15. */
  readonly step?: number
  /** How a minute is read out. Defaults to the 24-hour clock. */
  readonly formatMinute?: (minute: number) => string
}

export interface PlacementApi {
  /** The placement in progress, to draw as a preview, or `null`. */
  readonly placement: Placement | null
  /** The pointer while a pointer drag is in progress, to position a ghost that follows it. */
  readonly pointer: { readonly x: number; readonly y: number } | null
  /**
   * Props for a task's drag handle: a `<button>`. Drag it with a pointer, or press Enter or Space to
   * pick it up, the arrow keys to move it, Enter or Space to drop it and Escape to cancel.
   * Give the handle `touch-action: none` so touch drags do not scroll the page.
   */
  readonly handleProps: (taskId: string) => {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void
    onBlur: () => void
    "aria-pressed": boolean
  }
  /** Starts a keyboard placement for a task, for example from a "Schedule" menu item. */
  readonly startKeyboard: (taskId: string) => void
  /** Keys for an element that holds focus during a keyboard placement started with `startKeyboard`. */
  readonly onPlacementKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void
  readonly cancel: () => void
  /** Instructions to reference with `aria-describedby` from every drag handle. */
  readonly instructions: string
}

const DRAG_THRESHOLD = 4
const EDGE = 56

export function usePlacement(options: PlacementOptions): PlacementApi {
  const [placement, setPlacement] = useState<Placement | null>(null)
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)

  // Latest options, read by window listeners that outlive a render.
  const optionsRef = useRef(options)
  useEffect(() => {
    optionsRef.current = options
  })
  const placementRef = useRef<Placement | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)

  const step = options.step ?? SNAP
  const format = options.formatMinute ?? formatClock

  const set = (next: Placement | null) => {
    placementRef.current = next
    setPlacement(next)
  }

  const say = (message: string) => optionsRef.current.announce?.(message)

  const taskById = (taskId: string) => optionsRef.current.tasks.find((task) => task.id === taskId)

  useEffect(() => () => cleanupRef.current?.(), [])

  const cancel = () => {
    const current = placementRef.current
    cleanupRef.current?.()
    cleanupRef.current = null
    setPointer(null)
    if (current) {
      const task = taskById(current.taskId)
      set(null)
      if (task) say(`Cancelled. ${task.title} stays ${task.start === null ? "unscheduled" : `at ${format(task.start)}`}.`)
    }
  }

  const commit = () => {
    const current = placementRef.current
    if (!current) return
    const task = taskById(current.taskId)
    set(null)
    setPointer(null)
    if (!task) return
    optionsRef.current.onPlace(current.taskId, current.minute)
    say(`${task.title} scheduled at ${format(current.minute)}.`)
  }

  const startKeyboard = (taskId: string) => {
    const task = taskById(taskId)
    if (!task) return
    const initial = task.start ?? optionsRef.current.suggestStart?.(task) ?? 9 * 60
    const minute = snapMinute(initial, task.duration, step)
    set({ taskId, minute, duration: task.duration, mode: "keyboard", overTimeline: true })
    say(
      `Picked up ${task.title}, at ${format(minute)}. Use the arrow keys to move it, Enter to drop it, Escape to cancel.`,
    )
  }

  const moveKeyboard = (delta: number | "start" | "end") => {
    const current = placementRef.current
    if (!current) return
    const target =
      delta === "start" ? 0 : delta === "end" ? MINUTES_IN_DAY - current.duration : current.minute + delta
    const minute = snapMinute(target, current.duration, step)
    if (minute === current.minute) return
    set({ ...current, minute })
    say(format(minute))
  }

  const onPlacementKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const current = placementRef.current
    if (!current || current.mode !== "keyboard") return
    const big = event.shiftKey ? 60 : step
    switch (event.key) {
      case "ArrowUp":
      case "ArrowLeft":
        moveKeyboard(-big)
        break
      case "ArrowDown":
      case "ArrowRight":
        moveKeyboard(big)
        break
      case "PageUp":
        moveKeyboard(-60)
        break
      case "PageDown":
        moveKeyboard(60)
        break
      case "Home":
        moveKeyboard("start")
        break
      case "End":
        moveKeyboard("end")
        break
      case "Enter":
      case " ":
        commit()
        break
      case "Escape":
        cancel()
        break
      case "Tab":
        cancel()
        return
      default:
        return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  const onPointerDown = (taskId: string, event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    const task = taskById(taskId)
    if (!task) return
    if (placementRef.current?.mode === "keyboard") cancel()

    const startX = event.clientX
    const startY = event.clientY
    const downMinute = optionsRef.current.pointToMinute(startX, startY)
    // Keep the spot you grabbed under the pointer when moving a block already on the timeline.
    const grabOffset = task.start !== null && downMinute !== null ? downMinute - task.start : 0
    let dragging = false
    let last = { x: startX, y: startY }
    let frame = 0

    const update = () => {
      const raw = optionsRef.current.pointToMinute(last.x, last.y)
      const previous = placementRef.current
      const minute =
        raw === null
          ? (previous?.minute ?? task.start ?? 0)
          : snapMinute(raw - grabOffset, task.duration, step)
      if (previous && previous.minute === minute && previous.overTimeline === (raw !== null)) return
      set({ taskId, minute, duration: task.duration, mode: "pointer", overTimeline: raw !== null })
    }

    const autoScroll = () => {
      frame = 0
      const container = optionsRef.current.scrollContainer?.current
      if (!dragging || !container) return
      const rect = container.getBoundingClientRect()
      let dx = 0
      let dy = 0
      if (last.y < rect.top + EDGE && last.y > rect.top - EDGE) dy = -1
      else if (last.y > rect.bottom - EDGE && last.y < rect.bottom + EDGE) dy = 1
      if (last.x < rect.left + EDGE && last.x > rect.left - EDGE) dx = -1
      else if (last.x > rect.right - EDGE && last.x < rect.right + EDGE) dx = 1
      if (dx === 0 && dy === 0) return
      const before = { left: container.scrollLeft, top: container.scrollTop }
      container.scrollBy({ left: dx * 10, top: dy * 10, behavior: "instant" })
      if (container.scrollLeft !== before.left || container.scrollTop !== before.top) update()
      frame = requestAnimationFrame(autoScroll)
    }

    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== event.pointerId) return
      last = { x: moveEvent.clientX, y: moveEvent.clientY }
      if (!dragging) {
        if (Math.hypot(last.x - startX, last.y - startY) < DRAG_THRESHOLD) return
        dragging = true
        document.documentElement.dataset.tideDragging = ""
        say(`Dragging ${task.title}.`)
      }
      moveEvent.preventDefault()
      setPointer(last)
      update()
      if (!frame) frame = requestAnimationFrame(autoScroll)
    }

    const onUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== event.pointerId) return
      const current = placementRef.current
      const wasDragging = dragging
      cleanup()
      cleanupRef.current = null
      setPointer(null)
      if (!wasDragging) return
      if (current?.overTimeline) commit()
      else {
        set(null)
        say(`Dropped outside the timeline. ${task.title} did not move.`)
      }
    }

    const onCancelPointer = () => {
      cancel()
    }

    const onKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape" && dragging) {
        keyEvent.preventDefault()
        cancel()
      }
    }

    // A click that ends a drag should not also activate whatever is under the pointer.
    const swallowClick = (clickEvent: MouseEvent) => {
      if (dragging) {
        clickEvent.stopPropagation()
        clickEvent.preventDefault()
      }
    }

    const cleanup = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancelPointer)
      window.removeEventListener("keydown", onKey, true)
      delete document.documentElement.dataset.tideDragging
      // Let the click that follows pointerup be swallowed, then stop listening.
      setTimeout(() => window.removeEventListener("click", swallowClick, true), 0)
    }

    cleanupRef.current?.()
    cleanupRef.current = cleanup
    window.addEventListener("pointermove", onMove, { passive: false })
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancelPointer)
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("click", swallowClick, true)
  }

  const handleProps = (taskId: string) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => onPointerDown(taskId, event),
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
      const current = placementRef.current
      if (current?.mode === "keyboard" && current.taskId === taskId) {
        onPlacementKeyDown(event)
        return
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault()
        startKeyboard(taskId)
      }
    },
    onBlur: () => {
      const current = placementRef.current
      if (current?.mode === "keyboard" && current.taskId === taskId) cancel()
    },
    "aria-pressed": placement?.taskId === taskId,
  })

  return {
    placement,
    pointer,
    handleProps,
    startKeyboard,
    onPlacementKeyDown,
    cancel,
    instructions:
      "Drag to the timeline, or press Enter to pick up, arrow keys to move by 15 minutes, Shift with an arrow to move by an hour, Enter to drop and Escape to cancel.",
  }
}

/* ------------------------------------------------------------------------------------------------
 * Side-by-side lanes for blocks that overlap in time
 * ---------------------------------------------------------------------------------------------- */

export interface Lane {
  /** Which lane the block sits in, from 0. */
  readonly lane: number
  /** How many lanes its cluster of overlapping blocks needs. */
  readonly lanes: number
}

/** Assigns overlapping blocks to lanes, like a calendar does. */
export function layoutLanes(
  blocks: readonly { readonly id: string; readonly start: number; readonly duration: number }[],
): Map<string, Lane> {
  const sorted = blocks.toSorted((a, b) => a.start - b.start || b.duration - a.duration)
  const result = new Map<string, Lane>()
  let cluster: { id: string; lane: number }[] = []
  let laneEnds: number[] = []
  let clusterEnd = -1

  const flush = () => {
    const lanes = laneEnds.length
    for (const item of cluster) result.set(item.id, { lane: item.lane, lanes })
    cluster = []
    laneEnds = []
  }

  for (const block of sorted) {
    if (block.start >= clusterEnd) flush()
    let lane = laneEnds.findIndex((end) => end <= block.start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(block.start + block.duration)
    } else {
      laneEnds[lane] = block.start + block.duration
    }
    cluster.push({ id: block.id, lane })
    clusterEnd = Math.max(clusterEnd, block.start + block.duration)
  }
  flush()
  return result
}
