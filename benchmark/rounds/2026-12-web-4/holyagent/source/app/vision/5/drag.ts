"use client"

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react"

import { DAY_END, DAY_START, type Task } from "../../tide/data"
import { findFreeSlot, formatClock, overlaps, snap } from "../../tide/time"

/** Where a lifted task would go: a time on the page, or back to the unscheduled list. */
export type Target = { readonly kind: "time"; readonly start: number } | { readonly kind: "foot" }

export interface Lift {
  readonly id: string
  readonly mode: "pointer" | "key"
  readonly target: Target
  /** The insertion mark's offset from the top of the timeline, in pixels. */
  readonly caretTop: number
  /** Titles of the tasks the target would overlap. */
  readonly clash: readonly string[]
  /** The line's box when a pointer picked it up, to place the floating copy. */
  readonly origin: { readonly left: number; readonly top: number; readonly width: number } | null
}

/** A stretch of the page and the stretch of the day it stands for. */
interface Segment {
  readonly top: number
  readonly bottom: number
  readonly from: number
  readonly to: number
}

interface PointerDrag {
  readonly id: string
  readonly pointerId: number
  readonly x0: number
  readonly y0: number
  readonly line: HTMLElement | null
  x: number
  y: number
  started: boolean
  stopScroll: (() => void) | null
  stopKeys: (() => void) | null
}

/** The latest start, on the quarter hour, at which a task of `minutes` still ends by DAY_END. */
export function lastStart(minutes: number): number {
  return Math.max(DAY_START, Math.floor((DAY_END - minutes) / 15) * 15)
}

/**
 * Reads the page's map from height to time: every gap and line in the timeline carries the minutes
 * it stands for in `data-from` and `data-to`. Offsets are from the top of the timeline.
 */
function measure(timeline: HTMLElement): Segment[] {
  const origin = timeline.getBoundingClientRect().top
  return Array.from(timeline.querySelectorAll<HTMLElement>("[data-from]"), (element) => {
    const box = element.getBoundingClientRect()
    return {
      top: box.top - origin,
      bottom: box.bottom - origin,
      from: Number(element.dataset.from),
      to: Number(element.dataset.to),
    }
  })
}

function minutesAt(segments: readonly Segment[], y: number): number {
  const first = segments[0]
  if (first === undefined || y <= first.top) return first?.from ?? DAY_START
  for (const segment of segments) {
    if (y >= segment.top && y <= segment.bottom) {
      const height = segment.bottom - segment.top
      if (height <= 0) return segment.from
      return segment.from + ((y - segment.top) / height) * (segment.to - segment.from)
    }
  }
  return segments.at(-1)?.to ?? DAY_END
}

function offsetOf(segments: readonly Segment[], minutes: number): number {
  for (const segment of segments) {
    if (segment.to > segment.from && minutes >= segment.from && minutes <= segment.to) {
      const share = (minutes - segment.from) / (segment.to - segment.from)
      return segment.top + share * (segment.bottom - segment.top)
    }
  }
  const after = segments.find((segment) => segment.from >= minutes)
  return after?.top ?? segments.at(-1)?.bottom ?? 0
}

function footOffset(segments: readonly Segment[]): number {
  return (segments.at(-1)?.bottom ?? 0) + 24
}

function sameTarget(a: Target, b: Target): boolean {
  if (a.kind === "foot" || b.kind === "foot") return a.kind === b.kind
  return a.start === b.start
}

/** Moves a target by `delta` minutes; past the end of the day it drops to the unscheduled list. */
function shift(target: Target, delta: number, minutes: number): Target {
  const last = lastStart(minutes)
  if (target.kind === "foot") return delta < 0 ? { kind: "time", start: last } : target
  const next = target.start + delta
  if (next > last) return { kind: "foot" }
  return { kind: "time", start: Math.max(DAY_START, next) }
}

/** Scrolls the window while a drag holds the pointer near its top or bottom edge. */
function autoScroll(pointerY: () => number, onScroll: () => void): () => void {
  let frame = 0
  const tick = () => {
    const y = pointerY()
    const edge = 72
    const bottom = window.innerHeight - edge
    const speed =
      y < edge ? -Math.ceil((edge - y) / 4) : y > bottom ? Math.ceil((y - bottom) / 4) : 0
    if (speed !== 0) {
      window.scrollBy(0, speed)
      onScroll()
    }
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(frame)
}

interface MoverOptions {
  readonly tasks: readonly Task[]
  readonly nowMinutes: number | null
  readonly announce: (text: string) => void
  /** Writes the task in at `start`, or sends it to the unscheduled list with null. */
  readonly place: (task: Task, start: number | null) => void
}

/**
 * Moving a task with a pointer (drag its handle) or the keyboard (Enter on the handle, arrow keys,
 * Enter to place, Escape to cancel). Both paths share one target and one insertion mark.
 */
export function useMover({ tasks, nowMinutes, announce, place }: MoverOptions) {
  const [lift, setLiftState] = useState<Lift | null>(null)
  const liftRef = useRef<Lift | null>(null)
  const timelineRef = useRef<HTMLDivElement | null>(null)
  const ghostRef = useRef<HTMLElement | null>(null)
  const segmentsRef = useRef<Segment[]>([])
  const pointerRef = useRef<PointerDrag | null>(null)
  const focusAfter = useRef<string | null>(null)
  /** Set when a drag has just ended, so the click that follows it is not taken for a tap. */
  const draggedRef = useRef(false)

  useEffect(() => {
    const id = focusAfter.current
    if (id === null) return
    focusAfter.current = null
    document.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus()
  })

  // A drag still held when the page goes away must not leave its listeners behind.
  useEffect(
    () => () => {
      const drag = pointerRef.current
      drag?.stopScroll?.()
      drag?.stopKeys?.()
    },
    [],
  )

  const setLift = (next: Lift | null) => {
    liftRef.current = next
    setLiftState(next)
  }

  const quoted = (task: Task) => `“${task.title}”`

  const clashes = (task: Task, target: Target) =>
    target.kind === "foot"
      ? []
      : tasks
          .filter(
            (other) =>
              other.id !== task.id &&
              other.start !== null &&
              overlaps(target.start, task.minutes, other.start, other.minutes),
          )
          .map((other) => other.title)

  const describe = (task: Task, target: Target) => {
    const segments = segmentsRef.current
    return {
      caretTop: target.kind === "foot" ? footOffset(segments) : offsetOf(segments, target.start),
      clash: clashes(task, target),
    }
  }

  const spoken = (target: Target, clash: readonly string[]) => {
    const where = target.kind === "foot" ? "unscheduled" : formatClock(target.start)
    return clash.length === 0 ? where : `${where}, overlapping ${clash.join(" and ")}`
  }

  const commit = (task: Task, target: Target) => {
    if (target.kind === "time") {
      if (task.start === target.start) {
        announce(`${quoted(task)} stays at ${formatClock(target.start)}.`)
        return
      }
      place(task, target.start)
      const clash = clashes(task, target)
      const note = clash.length === 0 ? "" : `, overlapping ${clash.join(" and ")}`
      announce(`${quoted(task)} written in at ${formatClock(target.start)}${note}.`)
    } else if (task.start !== null) {
      place(task, null)
      announce(`${quoted(task)} moved to the unscheduled list.`)
    } else {
      announce(`${quoted(task)} stays in the unscheduled list.`)
    }
  }

  const announceCancel = (task: Task) => {
    const where = task.start === null ? "unscheduled" : `at ${formatClock(task.start)}`
    announce(`Move cancelled; ${quoted(task)} stays ${where}.`)
  }

  const cancel = (task: Task) => {
    setLift(null)
    announceCancel(task)
  }

  /** Picks a task up for the keyboard. */
  const pickUp = (task: Task) => {
    const timeline = timelineRef.current
    if (timeline === null || liftRef.current !== null) return
    segmentsRef.current = measure(timeline)
    const from = Math.max(DAY_START, nowMinutes ?? DAY_START)
    const first =
      task.start ?? findFreeSlot(tasks, task.minutes, Math.min(from, DAY_END), DAY_END, task.id)
    const target: Target = { kind: "time", start: Math.min(first, lastStart(task.minutes)) }
    const described = describe(task, target)
    setLift({ id: task.id, mode: "key", target, origin: null, ...described })
    announce(
      `Picked up ${quoted(task)}, at ${spoken(target, described.clash)}. Arrow keys move it by 15 minutes, Page Up and Page Down by an hour; Enter places it, Escape cancels.`,
    )
  }

  const moveBy = (task: Task, current: Lift, next: Target) => {
    if (sameTarget(current.target, next)) return
    const described = describe(task, next)
    setLift({ ...current, target: next, ...described })
    announce(spoken(next, described.clash))
  }

  const pointerTarget = (task: Task, clientY: number): Target => {
    const timeline = timelineRef.current
    if (timeline === null) return { kind: "foot" }
    const y = clientY - timeline.getBoundingClientRect().top
    const segments = segmentsRef.current
    if (y > footOffset(segments)) return { kind: "foot" }
    const start = snap(minutesAt(segments, y), 15)
    return { kind: "time", start: Math.min(Math.max(DAY_START, start), lastStart(task.minutes)) }
  }

  const moveGhost = () => {
    const drag = pointerRef.current
    const ghost = ghostRef.current
    if (drag === null || ghost === null) return
    ghost.style.transform = `translate3d(${drag.x - drag.x0}px, ${drag.y - drag.y0}px, 0)`
  }

  const track = (task: Task) => {
    const drag = pointerRef.current
    const current = liftRef.current
    if (drag === null || current === null) return
    const next = pointerTarget(task, drag.y)
    if (sameTarget(current.target, next)) return
    setLift({ ...current, target: next, ...describe(task, next) })
  }

  /** Ends a pointer drag: a drop writes the task in, anything else leaves it where it was. */
  const endPointer = (commitDrop: boolean, task: Task) => {
    const drag = pointerRef.current
    if (drag === null) return
    pointerRef.current = null
    drag.stopScroll?.()
    drag.stopKeys?.()
    if (!drag.started) return
    draggedRef.current = true
    const current = liftRef.current
    setLift(null)
    // Keyboard focus follows the task, as it does after a keyboard drop.
    focusAfter.current = task.id
    if (commitDrop && current !== null) commit(task, current.target)
  }

  /** Props for the handle of a task's line: the grip a pointer drags and a keyboard lifts. */
  const handleProps = (task: Task) => ({
    "data-handle": task.id,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || liftRef.current !== null || pointerRef.current !== null) return
      event.currentTarget.setPointerCapture(event.pointerId)
      draggedRef.current = false
      pointerRef.current = {
        id: task.id,
        pointerId: event.pointerId,
        x0: event.clientX,
        y0: event.clientY,
        x: event.clientX,
        y: event.clientY,
        line: event.currentTarget.closest<HTMLElement>("[data-line]"),
        started: false,
        stopScroll: null,
        stopKeys: null,
      }
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const drag = pointerRef.current
      if (drag === null || drag.pointerId !== event.pointerId) return
      drag.x = event.clientX
      drag.y = event.clientY
      if (!drag.started) {
        const timeline = timelineRef.current
        if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 5 || timeline === null) return
        drag.started = true
        segmentsRef.current = measure(timeline)
        const box = drag.line?.getBoundingClientRect()
        const target = pointerTarget(task, drag.y)
        setLift({
          id: task.id,
          mode: "pointer",
          target,
          origin: box === undefined ? null : { left: box.left, top: box.top, width: box.width },
          ...describe(task, target),
        })
        drag.stopScroll = autoScroll(
          () => pointerRef.current?.y ?? window.innerHeight / 2,
          () => track(task),
        )
        // Escape cancels the drag wherever focus is: Safari does not focus a button on click.
        const onKey = (keyEvent: globalThis.KeyboardEvent) => {
          if (keyEvent.key !== "Escape") return
          keyEvent.preventDefault()
          endPointer(false, task)
          announceCancel(task)
        }
        window.addEventListener("keydown", onKey)
        drag.stopKeys = () => window.removeEventListener("keydown", onKey)
      }
      moveGhost()
      track(task)
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (pointerRef.current?.pointerId === event.pointerId) endPointer(true, task)
    },
    onPointerCancel: () => endPointer(false, task),
    onLostPointerCapture: () => endPointer(false, task),
    onClick: (event: MouseEvent<HTMLElement>) => {
      // Enter, Space and assistive technology send a click with detail 0. A pointer click
      // (detail 1 or more) does the same, once it is known not to be the tail of a drag, and takes
      // focus itself because Safari does not focus a button on click.
      if (event.detail !== 0) {
        if (draggedRef.current) {
          draggedRef.current = false
          return
        }
        event.currentTarget.focus()
      }
      const current = liftRef.current
      if (current === null) {
        pickUp(task)
      } else if (current.id === task.id && current.mode === "key") {
        setLift(null)
        focusAfter.current = task.id
        commit(task, current.target)
      }
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const current = liftRef.current
      if (current === null || current.id !== task.id || current.mode !== "key") return
      const at = current.target
      switch (event.key) {
        case "ArrowUp":
          moveBy(task, current, shift(at, -15, task.minutes))
          break
        case "ArrowDown":
          moveBy(task, current, shift(at, 15, task.minutes))
          break
        case "PageUp":
          moveBy(task, current, shift(at, -60, task.minutes))
          break
        case "PageDown":
          moveBy(task, current, shift(at, 60, task.minutes))
          break
        case "Home":
          moveBy(task, current, { kind: "time", start: DAY_START })
          break
        case "End":
          moveBy(task, current, { kind: "time", start: lastStart(task.minutes) })
          break
        case "Escape":
          cancel(task)
          break
        default:
          return
      }
      event.preventDefault()
    },
    onBlur: () => {
      const current = liftRef.current
      if (current?.id === task.id && current.mode === "key") cancel(task)
    },
  })

  /** Attaches the floating copy that follows the pointer. */
  const attachGhost = (element: HTMLElement | null) => {
    ghostRef.current = element
    moveGhost()
  }

  return { lift, timelineRef, attachGhost, handleProps, pickUp }
}
