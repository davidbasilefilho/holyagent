"use client"

/**
 * Moving tasks around the dial: pointer drags from the unscheduled list or along the ring, and the
 * keyboard alternative (Space picks a task up, arrows move the preview, Enter places it, Escape
 * cancels). Both produce one `Preview` that the dial draws, and both announce every step.
 */

import { useEffect, useRef, useState } from "react"
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react"

import { SLOT_MINUTES, clampStart, firstFreeStart, overlapping, type Task } from "../../tide/data"
import { describeConflicts, describeSlot, pointerMinutes } from "./geometry"

export interface Preview {
  readonly id: string
  /** The snapped start on the ring, or `null` while the pointer is off the ring. */
  readonly start: number | null
  /** The scheduled tasks a drop here would overlap. */
  readonly conflicts: readonly Task[]
  /** True while a scheduled task hovers over the unscheduled list, where a drop unschedules it. */
  readonly toList: boolean
  readonly mode: "pointer" | "keyboard"
}

export interface FloatingTask {
  readonly id: string
  readonly x: number
  readonly y: number
  /** Which side of the pointer the floating task trails to. */
  readonly side: "left" | "right"
}

interface Config {
  readonly tasks: readonly Task[]
  readonly dialRef: RefObject<HTMLElement | null>
  readonly listRef: RefObject<HTMLElement | null>
  /** How far the dial is turned on screen, in degrees. */
  readonly rotation: number
  readonly reducedMotion: boolean
  schedule: (id: string, start: number) => void
  unschedule: (id: string) => void
  select: (id: string, turn?: boolean) => void
  announce: (text: string) => void
}

interface PointerDrag {
  readonly id: string
  readonly source: "list" | "ring"
  readonly x: number
  readonly y: number
  readonly start: number | null
  readonly conflicts: readonly Task[]
  readonly overList: boolean
  readonly side: "left" | "right"
}

interface KeyboardGrab {
  readonly id: string
  readonly start: number
}

/** Pixels from the viewport edge where a drag scrolls the page. */
const EDGE = 72
/** Pixels the pointer moves before a press becomes a drag. */
const THRESHOLD = 5

function locate(config: Config, x: number, y: number, task: Task, grab: number) {
  const dial = config.dialRef.current
  const list = config.listRef.current
  const dialBox = dial?.getBoundingClientRect()
  const minutes = dialBox ? pointerMinutes(x, y, dialBox, config.rotation) : null
  const box = list?.getBoundingClientRect()
  const overList = box ? x >= box.left && x <= box.right && y >= box.top && y <= box.bottom : false
  const start = minutes === null || overList ? null : clampStart(minutes - grab, task.minutes)
  const conflicts = start === null ? [] : overlapping(config.tasks, start, task.minutes, task.id)
  // Over the left half of the dial the floating task trails to the left, so it stays off the
  // readout in the middle.
  const side: "left" | "right" =
    dialBox && x >= dialBox.left && x < dialBox.left + dialBox.width / 2 ? "left" : "right"
  return { start, conflicts, overList, side }
}

/** Lets the click that ends a drag pass without selecting or activating anything. */
function swallowNextClick() {
  const stop = (event: MouseEvent) => {
    event.stopPropagation()
    event.preventDefault()
  }
  window.addEventListener("click", stop, { capture: true, once: true })
  window.setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0)
}

function focusArc(id: string) {
  window.requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-arc="${id}"]`)?.focus()
  })
}

export function useDialDrag(config: Config) {
  const [pointer, setPointer] = useState<PointerDrag | null>(null)
  const [grab, setGrab] = useState<KeyboardGrab | null>(null)
  const latest = useRef(config)
  const cleanup = useRef<(() => void) | null>(null)

  useEffect(() => {
    latest.current = config
  })
  useEffect(() => () => cleanup.current?.(), [])

  function detach() {
    cleanup.current?.()
    cleanup.current = null
  }

  function beginPointer(event: ReactPointerEvent, id: string, source: "list" | "ring") {
    if (event.button !== 0 || !event.isPrimary) return
    const target = event.target as Element
    if (target.closest("[data-nodrag]")) return
    // A finger drags a list row only by its grip, so the list can still scroll.
    if (source === "list" && event.pointerType === "touch" && !target.closest("[data-grip]")) return
    const task = latest.current.tasks.find((item) => item.id === id)
    if (!task) return
    detach()

    const { pointerId, clientX, clientY } = event
    let dragging = false
    let lastX = clientX
    let lastY = clientY
    let scrollTimer = 0
    let grabOffset = 0
    if (source === "ring" && task.start !== null) {
      const dial = latest.current.dialRef.current
      const minutes = dial
        ? pointerMinutes(clientX, clientY, dial.getBoundingClientRect(), latest.current.rotation)
        : null
      if (minutes !== null) grabOffset = Math.min(Math.max(minutes - task.start, 0), task.minutes)
    }

    const update = () => {
      const current = latest.current.tasks.find((item) => item.id === id)
      if (!current) return
      const spot = locate(latest.current, lastX, lastY, current, grabOffset)
      setPointer({ id, source, x: lastX, y: lastY, ...spot })
    }

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return
      lastX = move.clientX
      lastY = move.clientY
      if (!dragging) {
        if (Math.hypot(lastX - clientX, lastY - clientY) < THRESHOLD) return
        dragging = true
        scrollTimer = window.setInterval(() => {
          if (lastY < EDGE) window.scrollBy(0, -Math.ceil((EDGE - lastY) / 4))
          else if (lastY > window.innerHeight - EDGE - 64) {
            window.scrollBy(0, Math.ceil((lastY - (window.innerHeight - EDGE - 64)) / 4))
          } else return
          update()
        }, 16)
      }
      update()
    }

    const finish = (up: PointerEvent) => {
      const current = latest.current.tasks.find((item) => item.id === id)
      setPointer(null)
      if (!current) return
      const { schedule, unschedule, select, announce } = latest.current
      const spot = locate(latest.current, up.clientX, up.clientY, current, grabOffset)
      if (spot.overList) {
        if (current.start === null) return
        unschedule(id)
        select(id, false)
        announce(`${current.title} is back in the unscheduled list.`)
      } else if (spot.start === null) {
        announce(`Dropped outside the dial. ${current.title} did not move.`)
      } else if (spot.conflicts.length > 0) {
        announce(
          `${current.title} was not placed. ${describeConflicts(spot.conflicts)}, so it stays where it was.`,
        )
      } else {
        schedule(id, spot.start)
        select(id, false)
        announce(
          `${current.start === null ? "Placed" : "Moved"} ${current.title}, ${describeSlot(spot.start, current.minutes)}.`,
        )
      }
    }

    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return
      detach()
      if (!dragging) return
      swallowNextClick()
      finish(up)
    }

    const onCancel = (cancel: PointerEvent) => {
      if (cancel.pointerId !== pointerId) return
      detach()
      setPointer(null)
    }

    const onKey = (key: KeyboardEvent) => {
      if (key.key !== "Escape") return
      detach()
      if (dragging) {
        setPointer(null)
        latest.current.announce(`Cancelled. ${task.title} did not move.`)
      }
    }

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onCancel)
    window.addEventListener("keydown", onKey)
    cleanup.current = () => {
      window.clearInterval(scrollTimer)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onCancel)
      window.removeEventListener("keydown", onKey)
    }
  }

  function pickUp(task: Task) {
    const start = task.start ?? firstFreeStart(config.tasks, task.minutes)
    if (start === null) {
      config.announce(`There is no free slot left on the dial for ${task.title}.`)
      return
    }
    setGrab({ id: task.id, start })
    config.select(task.id, false)
    config.dialRef.current?.scrollIntoView({
      block: "nearest",
      behavior: config.reducedMotion ? "auto" : "smooth",
    })
    const where =
      task.start === null
        ? `It is not scheduled yet. Preview at ${describeSlot(start, task.minutes)}.`
        : `It is at ${describeSlot(start, task.minutes)}.`
    config.announce(
      `Picked up ${task.title}. ${where} Arrow keys move it by 15 minutes, with Shift by an hour. Enter or Space places it, Escape cancels.`,
    )
  }

  function moveGrab(task: Task, delta: number) {
    if (!grab) return
    const next = clampStart(grab.start + delta, task.minutes)
    if (next === grab.start) {
      config.announce(`That is the edge of the day. ${describeSlot(next, task.minutes)}.`)
      return
    }
    const conflicts = overlapping(config.tasks, next, task.minutes, task.id)
    setGrab({ id: task.id, start: next })
    config.announce(
      `${describeSlot(next, task.minutes)}.${conflicts.length > 0 ? ` ${describeConflicts(conflicts)}.` : ""}`,
    )
  }

  function placeGrab(task: Task) {
    if (!grab) return
    const conflicts = overlapping(config.tasks, grab.start, task.minutes, task.id)
    if (conflicts.length > 0) {
      config.announce(
        `Cannot place it here. ${describeConflicts(conflicts)}. Move to a free slot, or press Escape to cancel.`,
      )
      return
    }
    config.schedule(task.id, grab.start)
    setGrab(null)
    config.announce(
      `${task.start === null ? "Placed" : "Moved"} ${task.title}, ${describeSlot(grab.start, task.minutes)}.`,
    )
    focusArc(task.id)
  }

  function cancelGrab(task: Task) {
    setGrab(null)
    config.announce(
      task.start === null
        ? `Cancelled. ${task.title} stays unscheduled.`
        : `Cancelled. ${task.title} stays at ${describeSlot(task.start, task.minutes)}.`,
    )
  }

  /** Key handling for anything that stands for a task: a list row or an arc. */
  function keyDown(event: ReactKeyboardEvent, task: Task) {
    if (grab?.id === task.id) {
      const step = event.shiftKey ? 60 : SLOT_MINUTES
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowUp":
          moveGrab(task, -step)
          break
        case "ArrowRight":
        case "ArrowDown":
          moveGrab(task, step)
          break
        case "Enter":
        case " ":
          placeGrab(task)
          break
        case "Escape":
          cancelGrab(task)
          break
        default:
          return
      }
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (event.key === " ") {
      event.preventDefault()
      pickUp(task)
    }
  }

  /** Keeps Space from also clicking a button after it picked a task up or placed it. */
  function keyUp(event: ReactKeyboardEvent) {
    if (event.key === " ") event.preventDefault()
  }

  /** Leaving a picked-up task by Tab or a click puts it back. */
  function blur(task: Task) {
    if (grab?.id === task.id) cancelGrab(task)
  }

  let preview: Preview | null = null
  if (pointer) {
    preview = {
      id: pointer.id,
      start: pointer.start,
      conflicts: pointer.conflicts,
      toList: pointer.overList && pointer.source === "ring",
      mode: "pointer",
    }
  } else if (grab) {
    const task = config.tasks.find((item) => item.id === grab.id)
    if (task) {
      preview = {
        id: grab.id,
        start: grab.start,
        conflicts: overlapping(config.tasks, grab.start, task.minutes, task.id),
        toList: false,
        mode: "keyboard",
      }
    }
  }
  const floating: FloatingTask | null = pointer
    ? { id: pointer.id, x: pointer.x, y: pointer.y, side: pointer.side }
    : null

  return {
    preview,
    floating,
    /** The task being moved, whichever way. */
    movingId: pointer?.id ?? grab?.id ?? null,
    /** True while the list is a drop target for a scheduled task. */
    unscheduleTarget: pointer !== null && pointer.source === "ring",
    beginPointer,
    keyDown,
    keyUp,
    blur,
  }
}
