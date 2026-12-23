"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import {
  clampStart,
  clockText,
  conflictAt,
  DAY_END,
  DAY_START,
  isScheduled,
  lengthText,
  nearestStart,
  snap,
  type Task,
} from "./model"
import type { Tide } from "./use-tide"

/** Where a drag was picked up: from the waiting list, or from the timeline. */
export type DragSource = "waiting" | "timeline"

export interface DragPoint {
  readonly x: number
  readonly y: number
  /** How far into the picked-up element the pointer took hold of it. */
  readonly grabX: number
  readonly grabY: number
  readonly source: DragSource
  readonly task: Task
}

/** Where the task would land: a start on the timeline, back with the waiting ones, or nowhere. */
export type DropTarget =
  | { readonly kind: "slot"; readonly start: number; readonly blocker: Task | undefined }
  | { readonly kind: "waiting" }

export interface ActiveDrag {
  readonly task: Task
  readonly source: DragSource
  readonly target: DropTarget | null
  readonly width: number
  readonly height: number
}

interface Options {
  readonly tide: Tide
  /**
   * Reads the pointer's place: the start of the day it points at in minutes, not yet snapped, or
   * `"waiting"` over the waiting list, or null anywhere else.
   */
  readonly locate: (point: DragPoint) => number | "waiting" | null
  /** Boxes that scroll along when the pointer comes near one of their edges. */
  readonly scrollers?: ReadonlyArray<RefObject<HTMLElement | null>>
  /** How a dropped task moves from the pointer into its place. */
  readonly settle: { readonly duration: number; readonly easing: string }
  /** A fixed place on the preview to hold it by, where the picked-up element is no fit for it. */
  readonly hold?: (task: Task) => { readonly x: number; readonly y: number }
  readonly onStart?: () => void
}

const MOUSE_SLOP = 5
const TOUCH_SLOP = 10
const LONG_PRESS_MS = 220
/** How far from the pointer, in minutes, a free slot may be to take the task. */
const REACH = 45
const EDGE = 44
const MAX_SPEED = 14

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

const sameTarget = (a: DropTarget | null, b: DropTarget | null) =>
  a?.kind === b?.kind &&
  (a?.kind !== "slot" || b?.kind !== "slot" || (a.start === b.start && a.blocker === b.blocker))

const speedAt = (position: number, from: number, to: number) => {
  const edge = Math.min(EDGE, (to - from) / 4)
  if (position < from + edge) return -MAX_SPEED * Math.min(1, (from + edge - position) / edge)
  if (position > to - edge) return MAX_SPEED * Math.min(1, (position - to + edge) / edge)
  return 0
}

/** The element that stands for a task on the page, where a settling task slides to. */
const elementOf = (id: number) =>
  [...document.querySelectorAll<HTMLElement>(`[data-task-block="${id}"]`)].find(
    (element) => element.getClientRects().length > 0,
  )

/** Moves the keyboard focus to a task once it is on the page in its new place. */
export const focusTask = (id: number) =>
  requestAnimationFrame(() => {
    const element = elementOf(id)
    const target = element?.closest("button") ?? element?.querySelector("button")
    target?.focus({ preventScroll: true })
  })

/**
 * Dragging tasks with a pointer: a mouse drags at once, a finger after a short press, so a list
 * still scrolls. The preview follows the pointer without rendering React, and only a change of the
 * slot it would take does. Escape cancels.
 */
export const useTaskDrag = ({
  tide,
  locate,
  scrollers,
  settle,
  hold: pinned,
  onStart,
}: Options) => {
  const [drag, setDrag] = useState<ActiveDrag | null>(null)
  const preview = useRef<HTMLElement | null>(null)
  const place = useRef({ x: 0, y: 0 })
  const dragging = useRef(false)
  const cleanup = useRef<(() => void) | null>(null)

  useEffect(() => {
    // Has to be there before the touch starts, or the browser scrolls and ends the drag.
    const hold = (event: TouchEvent) => {
      if (dragging.current) event.preventDefault()
    }
    document.addEventListener("touchmove", hold, { passive: false })
    return () => {
      document.removeEventListener("touchmove", hold)
      cleanup.current?.()
    }
  }, [])

  const previewRef = (element: HTMLElement | null) => {
    preview.current = element
    if (element !== null)
      element.style.transform = `translate3d(${place.current.x}px, ${place.current.y}px, 0)`
  }

  const begin = (event: ReactPointerEvent<HTMLElement | SVGElement>, task: Task) => {
    if (event.button !== 0 || !event.isPrimary || cleanup.current !== null) return
    const source: DragSource = isScheduled(task) ? "timeline" : "waiting"
    const box = event.currentTarget.getBoundingClientRect()
    const grip = pinned?.(task)
    const grabX = grip?.x ?? event.clientX - box.left
    const grabY = grip?.y ?? event.clientY - box.top
    const touch = event.pointerType !== "mouse"
    const from = { x: event.clientX, y: event.clientY }
    let point = from
    let target: DropTarget | null = null
    let frame = 0
    let press = 0

    const read = (): DropTarget | null => {
      const wanted = locate({ ...point, grabX, grabY, source, task })
      if (wanted === null) return null
      if (wanted === "waiting") return { kind: "waiting" }
      if (wanted < DAY_START - 60 || wanted > DAY_END) return null
      if (tide.policy === "strict") {
        const start = clampStart(snap(wanted), task.minutes)
        const blocker = conflictAt(tide.tasks, task.id, start, task.minutes)
        return { kind: "slot", start, blocker }
      }
      const start = nearestStart(tide.tasks, task.id, task.minutes, wanted)
      if (start !== null && Math.abs(start - wanted) <= REACH)
        return { kind: "slot", start, blocker: undefined }
      const taken = clampStart(snap(wanted), task.minutes)
      const blocker = conflictAt(tide.tasks, task.id, taken, task.minutes)
      return { kind: "slot", start: taken, blocker }
    }

    const follow = () => {
      place.current = { x: point.x - grabX, y: point.y - grabY }
      if (preview.current !== null)
        preview.current.style.transform = `translate3d(${place.current.x}px, ${place.current.y}px, 0)`
      const next = read()
      if (sameTarget(next, target)) return
      target = next
      setDrag({ task, source, target, width: box.width, height: box.height })
    }

    const scroll = () => {
      let moved = false
      for (const scroller of scrollers ?? []) {
        const element = scroller.current
        if (element === null) continue
        const area = element.getBoundingClientRect()
        const inside =
          point.x > area.left && point.x < area.right && point.y > area.top && point.y < area.bottom
        if (!inside) continue
        const left = element.scrollLeft
        const top = element.scrollTop
        element.scrollBy({
          left:
            element.scrollWidth > element.clientWidth ? speedAt(point.x, area.left, area.right) : 0,
          top:
            element.scrollHeight > element.clientHeight
              ? speedAt(point.y, area.top, area.bottom)
              : 0,
          behavior: "instant",
        })
        moved = moved || left !== element.scrollLeft || top !== element.scrollTop
      }
      if (!moved) {
        const speed = speedAt(point.y, 0, window.innerHeight)
        if (speed !== 0) window.scrollBy({ top: speed, behavior: "instant" })
      }
      follow()
      frame = requestAnimationFrame(scroll)
    }

    const lift = () => {
      dragging.current = true
      document.documentElement.dataset["dragging"] = ""
      place.current = { x: point.x - grabX, y: point.y - grabY }
      onStart?.()
      target = read()
      setDrag({ task, source, target, width: box.width, height: box.height })
      frame = requestAnimationFrame(scroll)
    }

    const end = () => {
      window.clearTimeout(press)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", drop)
      window.removeEventListener("pointercancel", end)
      window.removeEventListener("keydown", escape, true)
      window.removeEventListener("contextmenu", block, true)
      cleanup.current = null
      if (!dragging.current) return
      dragging.current = false
      delete document.documentElement.dataset["dragging"]
      setDrag(null)
      // The release that ends a drag is no press of the task under the pointer.
      window.addEventListener("click", block, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener("click", block, true), 50)
    }

    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== event.pointerId) return
      point = { x: moved.clientX, y: moved.clientY }
      if (dragging.current) return
      const distance = Math.hypot(point.x - from.x, point.y - from.y)
      if (touch && distance > TOUCH_SLOP) end()
      if (!touch && distance > MOUSE_SLOP) lift()
    }

    const drop = (released: PointerEvent) => {
      if (released.pointerId !== event.pointerId) return
      if (!dragging.current) return end()
      point = { x: released.clientX, y: released.clientY }
      follow()
      const landed = target
      end()
      if (landed === null) return
      if (landed.kind === "waiting") tide.unschedule(task.id)
      else if (landed.blocker === undefined) tide.schedule(task.id, landed.start)
      else {
        tide.say(
          `${task.title} needs ${lengthText(task.minutes)}, and ${landed.blocker.title} is in the way at ${clockText(landed.start)}.`,
          "error",
        )
        return
      }
      if (prefersReducedMotion()) return
      const { x, y } = place.current
      requestAnimationFrame(() => {
        const element = elementOf(task.id)
        if (element === undefined) return
        const area = element.getBoundingClientRect()
        element.animate(
          { translate: [`${x - area.left}px ${y - area.top}px`, "0px 0px"] },
          { duration: settle.duration, easing: settle.easing },
        )
      })
    }

    const escape = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || !dragging.current) return
      key.preventDefault()
      key.stopPropagation()
      end()
    }

    const block = (blocked: Event) => {
      blocked.preventDefault()
      blocked.stopPropagation()
    }

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", drop)
    window.addEventListener("pointercancel", end)
    window.addEventListener("keydown", escape, true)
    if (touch) {
      window.addEventListener("contextmenu", block, true)
      press = window.setTimeout(lift, LONG_PRESS_MS)
    }
    cleanup.current = end
  }

  return { drag, previewRef, begin }
}

export type TaskDrag = ReturnType<typeof useTaskDrag>
