import { useRef, useState } from "react"
import type { PointerEvent as ReactPointerEvent, RefObject } from "react"

import { DAY_START, SLOT_MINUTES, clampStart, overlapping, type Task } from "../../tide/data"
import { PER_ROW, ROWS } from "./model"

export interface DragState {
  readonly taskId: string
  readonly source: "queue" | "matrix"
  /** Pointer position in the viewport. */
  readonly x: number
  readonly y: number
  /** Snapped start of the slot preview, or `null` while the pointer is off the card. */
  readonly start: number | null
  /** The tasks the preview would overlap. */
  readonly clash: readonly Task[]
  readonly overQueue: boolean
}

export interface DropResult {
  readonly task: Task
  readonly source: "queue" | "matrix"
  readonly start: number | null
  readonly clash: readonly Task[]
  readonly overQueue: boolean
}

interface Options {
  /** The area of the card that holds the four cell columns and every hour row. */
  readonly cellsRef: RefObject<HTMLElement | null>
  /** The queue panel, where a dropped scheduled task goes back to unscheduled. */
  readonly queueRef: RefObject<HTMLElement | null>
  readonly onDrop: (result: DropResult) => void
  /** The pointer was released without moving: a plain click or tap. */
  readonly onTap: (task: Task, source: "queue" | "matrix") => void
}

interface Session {
  readonly task: Task
  readonly tasks: readonly Task[]
  readonly source: "queue" | "matrix"
  readonly originX: number
  readonly originY: number
  x: number
  y: number
  active: boolean
  /** Minutes between the task's start and the cell the pointer grabbed. */
  grab: number
  frame: number
  stop: () => void
}

const MOVE_THRESHOLD = 5
const EDGE = 96

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high)
}

function slotUnder(rect: DOMRect, x: number, y: number): number | null {
  // The hour labels sit just left of the cells and count as the first column.
  if (x < rect.left - 64 || x > rect.right || y < rect.top || y >= rect.bottom) return null
  const col = clamp(Math.floor((x - rect.left) / (rect.width / PER_ROW)), 0, PER_ROW - 1)
  const row = clamp(Math.floor((y - rect.top) / (rect.height / ROWS)), 0, ROWS - 1)
  return DAY_START + row * 60 + col * SLOT_MINUTES
}

function inside(rect: DOMRect | undefined, x: number, y: number): boolean {
  return (
    rect !== undefined && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  )
}

/**
 * Pointer drag of a task between the queue and the card: a ghost follows the pointer, a slot
 * preview snaps to 15 minutes, and the page scrolls when the pointer nears its top or bottom edge.
 */
export function useDrag(options: Options): {
  readonly drag: DragState | null
  readonly begin: (
    event: ReactPointerEvent,
    task: Task,
    tasks: readonly Task[],
    source: "queue" | "matrix",
  ) => void
} {
  const [drag, setDrag] = useState<DragState | null>(null)
  const session = useRef<Session | null>(null)

  function resolve(current: Session): DragState {
    const rect = options.cellsRef.current?.getBoundingClientRect()
    const slot = rect ? slotUnder(rect, current.x, current.y) : null
    const start = slot === null ? null : clampStart(slot - current.grab, current.task.minutes)
    const clash =
      start === null ? [] : overlapping(current.tasks, start, current.task.minutes, current.task.id)
    return {
      taskId: current.task.id,
      source: current.source,
      x: current.x,
      y: current.y,
      start,
      clash,
      overQueue: inside(options.queueRef.current?.getBoundingClientRect(), current.x, current.y),
    }
  }

  function begin(
    event: ReactPointerEvent,
    task: Task,
    tasks: readonly Task[],
    source: "queue" | "matrix",
  ) {
    if (session.current !== null) return
    if (event.pointerType === "mouse" && event.button !== 0) return
    const current: Session = {
      task,
      tasks,
      source,
      originX: event.clientX,
      originY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
      grab: 0,
      frame: 0,
      stop: () => {},
    }
    session.current = current

    const finish = () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey)
      window.cancelAnimationFrame(current.frame)
      session.current = null
      setDrag(null)
    }
    current.stop = finish

    const tick = () => {
      let dy = 0
      if (current.y < EDGE) dy = -Math.ceil((EDGE - current.y) / 5)
      else if (current.y > window.innerHeight - EDGE)
        dy = Math.ceil((current.y - (window.innerHeight - EDGE)) / 5)
      if (dy !== 0) {
        window.scrollBy(0, dy)
        setDrag(resolve(current))
      }
      current.frame = window.requestAnimationFrame(tick)
    }

    function onMove(moveEvent: PointerEvent) {
      current.x = moveEvent.clientX
      current.y = moveEvent.clientY
      if (!current.active) {
        if (Math.hypot(current.x - current.originX, current.y - current.originY) < MOVE_THRESHOLD)
          return
        current.active = true
        if (source === "matrix" && task.start !== null) {
          const rect = options.cellsRef.current?.getBoundingClientRect()
          const slot = rect ? slotUnder(rect, current.originX, current.originY) : null
          current.grab = slot === null ? 0 : slot - task.start
        }
        current.frame = window.requestAnimationFrame(tick)
      }
      setDrag(resolve(current))
    }

    function onUp() {
      if (!current.active) {
        finish()
        options.onTap(task, source)
        return
      }
      const result = resolve(current)
      finish()
      options.onDrop({
        task,
        source,
        start: result.start,
        clash: result.clash,
        overQueue: result.overQueue,
      })
    }

    function onCancel() {
      finish()
    }

    function onKey(keyEvent: KeyboardEvent) {
      if (keyEvent.key === "Escape") finish()
    }

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey)
  }

  return { drag, begin }
}
