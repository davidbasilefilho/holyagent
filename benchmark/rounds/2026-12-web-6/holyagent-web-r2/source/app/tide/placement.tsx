"use client"

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import { DAY_END, DAY_START, STEP, type Task } from "./data"
import { conflictAt, nearestFree, type Tide } from "./store"
import { clockTime, span } from "./time"

/** A task on its way to a place on the day, by pointer or by keyboard. */
export interface Draft {
  readonly task: Task
  readonly by: "pointer" | "keys"
  /** Where it would land, or null while it is over nothing. */
  readonly start: number | null
  /** The task in the way, when it cannot land there. */
  readonly conflict: Task | null
  /** Whether it is over the list of waiting tasks. */
  readonly overPile: boolean
}

interface PlacementOptions {
  readonly tide: Tide
  /** The minute of the day under a point of the screen, or null when the point is off the day. */
  readonly minuteAt: (x: number, y: number) => number | null
  /** Whether a point of the screen is over the list of waiting tasks. */
  readonly pileAt?: (x: number, y: number) => boolean
  /** Refuse a taken slot, with the reason, instead of moving to the closest free one. */
  readonly strict?: boolean
  /** The part of the day that scrolls; dragging near its edges moves it along. */
  readonly scroller?: RefObject<HTMLElement | null>
  /** Carry a waiting task by its middle instead of by its start. */
  readonly centered?: boolean
  /** Called when a drag or a keyboard move begins. */
  readonly onLift?: (task: Task) => void
}

const MOUSE_SLOP = 5
const TOUCH_SLOP = 10
const HOLD_MS = 240
const EDGE = 48

const speedAt = (point: number, low: number, high: number) => {
  if (point < low + EDGE) return -Math.min(1, (low + EDGE - point) / EDGE) * 14
  if (point > high - EDGE) return Math.min(1, (point - high + EDGE) / EDGE) * 14
  return 0
}

/**
 * Moves tasks onto the day, along it and back off it. A mouse drags a task at once; a finger holds
 * it first, or uses its grip, so the page still scrolls. {@link Placement.lift} starts the same move
 * without a drag, driven by {@link PlacingBar}.
 */
export const usePlacement = ({
  tide,
  minuteAt,
  pileAt,
  strict = false,
  centered = false,
  scroller,
  onLift,
}: PlacementOptions) => {
  const [draft, setDraft] = useState<Draft | null>(null)
  const ghost = useRef<HTMLDivElement | null>(null)
  const point = useRef({ x: 0, y: 0 })
  const abort = useRef<(() => void) | null>(null)

  useEffect(() => () => abort.current?.(), [])

  /** The draft of `task` with its start at `wanted`, moved to a free slot unless strict. */
  const settle = (task: Task, by: Draft["by"], wanted: number): Draft => {
    const snapped = Math.round(wanted / STEP) * STEP
    const start = Math.min(DAY_END - task.duration, Math.max(DAY_START, snapped))
    if (strict) {
      const conflict = conflictAt(tide.tasks, task.id, start, task.duration) ?? null
      return { task, by, start, conflict, overPile: false }
    }
    const free = nearestFree(tide.tasks, task.id, start, task.duration)
    return { task, by, start: free, conflict: null, overPile: false }
  }

  const land = (landing: Draft) => {
    if (landing.overPile) {
      if (landing.task.start !== null) tide.place(landing.task, null)
      return true
    }
    if (landing.start === null) return false
    if (landing.conflict !== null) {
      tide.toasts.add({
        title: `“${landing.task.title}” does not fit at ${clockTime(landing.start)}: “${landing.conflict.title}” is there`,
        timeout: 4500,
      })
      return false
    }
    if (landing.start !== landing.task.start) tide.place(landing.task, landing.start)
    return true
  }

  const carry = (event: ReactPointerEvent<Element>, task: Task) => {
    const target = event.target instanceof Element ? event.target : null
    if (event.button !== 0 || draft !== null || abort.current !== null) return
    if (target?.closest("[data-nodrag]")) return
    const { pointerId } = event
    const touch = event.pointerType !== "mouse"
    const onGrip = target?.closest("[data-grip]") !== null
    const origin = { x: event.clientX, y: event.clientY }
    const pressed = minuteAt(origin.x, origin.y)
    // A task already on the day keeps the point it was picked up by under the pointer.
    const loose = centered ? task.duration / 2 : 0
    const grab = task.start === null || pressed === null ? loose : pressed - task.start
    let lifted = false
    let last: Draft | null = null
    let frame = 0
    let hold = 0

    const track = () => {
      const { x, y } = point.current
      if (ghost.current) ghost.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
      const overPile = pileAt?.(x, y) === true
      const minute = overPile ? null : minuteAt(x, y)
      const next: Draft =
        minute === null
          ? { task, by: "pointer", start: null, conflict: null, overPile }
          : settle(task, "pointer", minute - grab)
      const same =
        last !== null &&
        last.start === next.start &&
        last.overPile === next.overPile &&
        last.conflict === next.conflict
      if (same) return
      last = next
      setDraft(next)
    }
    const scroll = () => {
      const { x, y } = point.current
      const box = scroller?.current?.getBoundingClientRect()
      const inside =
        box !== undefined &&
        x > box.left &&
        x < box.right &&
        y > box.top - 24 &&
        y < box.bottom + 24
      if (inside && scroller?.current) {
        const area = scroller.current
        if (area.scrollHeight > area.clientHeight + 1)
          area.scrollTop += speedAt(y, box.top, box.bottom)
        if (area.scrollWidth > area.clientWidth + 1)
          area.scrollLeft += speedAt(x, box.left, box.right)
      }
      const page = speedAt(y, 0, window.innerHeight)
      if (page !== 0) window.scrollBy(0, page)
      track()
      frame = requestAnimationFrame(scroll)
    }
    const lift = () => {
      lifted = true
      window.clearTimeout(hold)
      window.getSelection()?.removeAllRanges()
      document.documentElement.dataset["carrying"] = ""
      onLift?.(task)
      track()
      frame = requestAnimationFrame(scroll)
    }
    const end = () => {
      window.clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["carrying"]
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("touchmove", still)
      window.removeEventListener("contextmenu", still)
      abort.current = null
    }
    const cancel = () => {
      end()
      setDraft(null)
    }
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointerId) return
      point.current = { x: moved.clientX, y: moved.clientY }
      if (lifted) return
      const distance = Math.hypot(moved.clientX - origin.x, moved.clientY - origin.y)
      if (!touch || onGrip) {
        if (distance > MOUSE_SLOP) lift()
      } else if (distance > TOUCH_SLOP) end()
    }
    const up = (released: PointerEvent) => {
      if (released.pointerId !== pointerId) return
      point.current = { x: released.clientX, y: released.clientY }
      if (lifted) {
        track()
        // The click that ends a drag is not a press of the task.
        const swallow = (click: MouseEvent) => {
          click.stopPropagation()
          click.preventDefault()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        window.setTimeout(() => window.removeEventListener("click", swallow, true), 0)
        if (last !== null) land(last)
      }
      cancel()
    }
    const key = (pressedKey: KeyboardEvent) => {
      if (pressedKey.key !== "Escape" || !lifted) return
      pressedKey.stopPropagation()
      cancel()
    }
    const still = (held: Event) => {
      if (lifted) held.preventDefault()
    }

    point.current = origin
    abort.current = end
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key, true)
    window.addEventListener("touchmove", still, { passive: false })
    window.addEventListener("contextmenu", still)
    if (touch && !onGrip) hold = window.setTimeout(lift, HOLD_MS)
  }

  const say = (next: Draft) => {
    setDraft(next)
    if (next.start === null) tide.announce("There is no free slot long enough")
    else
      tide.announce(
        next.conflict === null
          ? span(next.start, next.task.duration)
          : `${span(next.start, next.task.duration)}, taken by ${next.conflict.title}`,
      )
  }

  const nudge = (minutes: number) => {
    if (draft === null || draft.start === null) return
    const { task, start } = draft
    if (strict) return say(settle(task, "keys", start + minutes))
    // Past a taken slot, on to the next free one in the same direction.
    const direction = Math.sign(minutes) * STEP
    for (
      let next = start + minutes;
      next >= DAY_START && next + task.duration <= DAY_END;
      next += direction
    )
      if (conflictAt(tide.tasks, task.id, next, task.duration) === undefined)
        return say({ ...draft, start: next })
  }

  const refocus = (id: string) =>
    window.setTimeout(() => {
      const all = document.querySelectorAll<HTMLElement>(`[data-lift="${id}"]`)
      ;[...all].find((element) => element.offsetParent !== null)?.focus()
    }, 30)

  return {
    draft,
    /** Put on the element that follows the pointer while `draft.by` is "pointer". */
    ghost: (element: HTMLDivElement | null) => {
      ghost.current = element
      const { x, y } = point.current
      if (element) element.style.transform = `translate3d(${x}px, ${y}px, 0)`
    },
    carry,
    /** Starts moving a task without a pointer drag. */
    lift: (task: Task) => {
      onLift?.(task)
      const quarter = Math.ceil(tide.now / STEP) * STEP
      const start =
        task.start ?? nearestFree(tide.tasks, task.id, quarter, task.duration) ?? quarter
      setDraft(settle(task, "keys", start))
    },
    nudge,
    drop: () => {
      if (draft === null || !land(draft)) return
      setDraft(null)
      refocus(draft.task.id)
    },
    unschedule: () => {
      if (draft === null) return
      tide.place(draft.task, null)
      setDraft(null)
      refocus(draft.task.id)
    },
    cancel: () => {
      if (draft === null) return
      setDraft(null)
      refocus(draft.task.id)
    },
  }
}

export type Placement = ReturnType<typeof usePlacement>

interface PlacingBarProps {
  readonly placement: Placement
  readonly className?: string | undefined
  /** What the vision calls the list of waiting tasks, as in "Back to the shelf". */
  readonly backLabel: string
  readonly dropLabel: string
  readonly earlier: ReactNode
  readonly later: ReactNode
}

/** One stable callback, so the control takes focus when it appears and never again. */
const focusOnce = (element: HTMLButtonElement | null) => element?.focus({ preventScroll: true })

const NUDGES: Readonly<Record<string, number>> = {
  ArrowUp: -STEP,
  ArrowLeft: -STEP,
  ArrowDown: STEP,
  ArrowRight: STEP,
  PageUp: -60,
  PageDown: 60,
}

/** The controls of a move made without dragging: arrow keys or buttons, then set down or cancel. */
export function PlacingBar({
  placement,
  className,
  backLabel,
  dropLabel,
  earlier,
  later,
}: PlacingBarProps) {
  const { draft } = placement
  if (draft === null || draft.by !== "keys") return null
  const { task, start, conflict } = draft
  const onKeyDown = (event: ReactKeyboardEvent) => {
    const minutes = NUDGES[event.key]
    if (minutes !== undefined) {
      event.preventDefault()
      placement.nudge(minutes)
    } else if (event.key === "Escape") {
      event.preventDefault()
      placement.cancel()
    }
  }
  return (
    <div
      role="toolbar"
      tabIndex={-1}
      aria-label={`Move ${task.title}`}
      className={className}
      data-taken={conflict === null ? undefined : ""}
      onKeyDown={onKeyDown}
    >
      <p data-part="where">
        <strong>{task.title}</strong>
        <span>
          {start === null
            ? "No free slot is long enough"
            : conflict === null
              ? span(start, task.duration)
              : `${clockTime(start)} is taken by ${conflict.title}`}
        </span>
      </p>
      <button type="button" onClick={() => placement.nudge(-STEP)}>
        {earlier}
      </button>
      <button type="button" onClick={() => placement.nudge(STEP)}>
        {later}
      </button>
      {task.start === null ? null : (
        <button type="button" onClick={placement.unschedule}>
          {backLabel}
        </button>
      )}
      <button type="button" onClick={placement.cancel}>
        Cancel
      </button>
      <button
        type="button"
        data-part="drop"
        ref={focusOnce}
        aria-disabled={start === null || conflict !== null}
        onClick={placement.drop}
      >
        {dropLabel}
      </button>
    </div>
  )
}
