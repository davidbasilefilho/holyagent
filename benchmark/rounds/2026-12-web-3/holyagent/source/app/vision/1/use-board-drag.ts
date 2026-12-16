import { useEffect, useEffectEvent, useRef, useState } from "react"
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react"

import {
  DAY_END,
  DAY_START,
  SLOT_MINUTES,
  clampStart,
  firstFreeStart,
  formatDuration,
  type Task,
} from "../../tide/data"
import {
  DAY_MINUTES,
  conflictSentence,
  conflictTitles,
  spokenRange,
  type DragSource,
} from "./model"

/** Pixels the pointer must travel before a press becomes a drag. */
const MOVE_THRESHOLD = 4
/** Distance from the top or bottom of the window where dragging scrolls the page. */
const EDGE = 72

/** A pointer press on a task that may become a drag. Fixed from press to release. */
export interface DragSession {
  readonly taskId: string
  readonly source: DragSource
  readonly pointerId: number
  readonly startX: number
  readonly startY: number
  /** Where inside the picked element the pointer grabbed it. */
  readonly grabX: number
  readonly grabY: number
  readonly width: number
  readonly height: number
  readonly minutes: number
}

/** Where the pointer is, and what a drop there would do. */
export interface DragLive {
  readonly x: number
  readonly y: number
  readonly over: "timeline" | "inbox" | null
  readonly start: number | null
}

/** A task picked up with the keyboard. */
export interface KeyboardMove {
  readonly taskId: string
  readonly source: DragSource
  readonly start: number
}

interface Options {
  readonly tasks: readonly Task[]
  readonly columnRef: RefObject<HTMLElement | null>
  readonly planeRef: RefObject<HTMLElement | null>
  readonly inboxRef: RefObject<HTMLElement | null>
  readonly schedule: (id: string, start: number) => void
  readonly unschedule: (id: string) => void
  readonly announce: (text: string) => void
}

function inside(rect: DOMRect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

/**
 * Drag and drop between the inbox and the timeline, with a pointer or the keyboard. A drop on the
 * timeline schedules or moves a task, a drop on the inbox unschedules it, and every outcome is
 * announced through `announce`.
 */
export function useBoardDrag({
  tasks,
  columnRef,
  planeRef,
  inboxRef,
  schedule,
  unschedule,
  announce,
}: Options) {
  const [session, setSession] = useState<DragSession | null>(null)
  const [live, setLive] = useState<DragLive | null>(null)
  const [kbd, setKbd] = useState<KeyboardMove | null>(null)
  const [recentId, setRecentId] = useState<string | null>(null)
  const moved = useRef(false)
  const pointer = useRef({ x: 0, y: 0 })
  const refocus = useRef<string | null>(null)
  const ignoreBlur = useRef(false)

  const evaluate = (active: DragSession): Pick<DragLive, "over" | "start"> => {
    const { x, y } = pointer.current
    const inbox = inboxRef.current
    if (inbox && inside(inbox.getBoundingClientRect(), x, y)) return { over: "inbox", start: null }
    const column = columnRef.current
    const plane = planeRef.current
    if (column && plane && inside(column.getBoundingClientRect(), x, y)) {
      const rect = plane.getBoundingClientRect()
      const raw = DAY_START + (y - active.grabY - rect.top) / (rect.height / DAY_MINUTES)
      return { over: "timeline", start: clampStart(raw, active.minutes) }
    }
    return { over: null, start: null }
  }

  const sync = (active: DragSession) => {
    setLive({ x: pointer.current.x, y: pointer.current.y, ...evaluate(active) })
  }

  const finish = (active: DragSession) => {
    const task = tasks.find((item) => item.id === active.taskId)
    const hit = evaluate(active)
    setSession(null)
    setLive(null)
    if (!task || !moved.current) return
    if (hit.over === "timeline" && hit.start !== null) {
      const clash = conflictSentence(conflictTitles(tasks, hit.start, task.minutes, task.id))
      schedule(task.id, hit.start)
      setRecentId(task.id)
      const verb = active.source === "inbox" ? "scheduled for" : "moved to"
      announce(`${task.title} ${verb} ${spokenRange(hit.start, task.minutes)}. ${clash}`.trim())
    } else if (hit.over === "inbox" && active.source === "timeline") {
      unschedule(task.id)
      setRecentId(task.id)
      announce(`${task.title} returned to the inbox.`)
    } else {
      announce(`${task.title} was not moved.`)
    }
  }

  const cancel = (active: DragSession, message: string) => {
    setSession(null)
    setLive(null)
    const task = tasks.find((item) => item.id === active.taskId)
    if (task && moved.current) announce(`${message} ${task.title} was not moved.`)
  }

  const onFinish = useEffectEvent(finish)
  const onCancel = useEffectEvent(cancel)
  const onSync = useEffectEvent(sync)
  const onNeedScroll = useEffectEvent((active: DragSession) => {
    if (!moved.current) return
    const { y } = pointer.current
    let step = 0
    if (y < EDGE) step = -Math.ceil(((EDGE - Math.max(y, 0)) / EDGE) * 18)
    else if (y > window.innerHeight - EDGE) {
      step = Math.ceil(((EDGE - Math.max(window.innerHeight - y, 0)) / EDGE) * 18)
    }
    if (step === 0) return
    window.scrollBy(0, step)
    sync(active)
  })

  useEffect(() => {
    if (!session) return
    pointer.current = { x: session.startX, y: session.startY }
    let frame = 0
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== session.pointerId) return
      pointer.current = { x: event.clientX, y: event.clientY }
      if (!moved.current) {
        const travelled = Math.hypot(event.clientX - session.startX, event.clientY - session.startY)
        if (travelled < MOVE_THRESHOLD) return
        moved.current = true
      }
      onSync(session)
    }
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== session.pointerId) return
      pointer.current = { x: event.clientX, y: event.clientY }
      onFinish(session)
    }
    const onAbort = (event: PointerEvent) => {
      if (event.pointerId === session.pointerId) onCancel(session, "Move cancelled.")
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel(session, "Move cancelled.")
    }
    const tick = () => {
      onNeedScroll(session)
      frame = window.requestAnimationFrame(tick)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onAbort)
    window.addEventListener("keydown", onKey)
    frame = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onAbort)
      window.removeEventListener("keydown", onKey)
    }
  }, [session])

  // After a keyboard placement the picked-up control is gone from the inbox: follow the task.
  useEffect(() => {
    const id = refocus.current
    if (id === null) return
    refocus.current = null
    ignoreBlur.current = false
    document.querySelector<HTMLElement>(`[data-block-handle="${id}"]`)?.focus()
  })

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>, task: Task, source: DragSource) => {
    if (event.button !== 0 || !event.isPrimary) return
    const target = event.target as Element
    if (!target.closest("[data-grip]")) {
      if (event.pointerType === "touch") return
      if (target.closest("button, a, input, textarea, select, [role='checkbox'], [data-nodrag]")) {
        return
      }
    }
    const rect = event.currentTarget.getBoundingClientRect()
    moved.current = false
    setKbd(null)
    setSession({
      taskId: task.id,
      source,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      grabX: event.clientX - rect.left,
      grabY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      minutes: task.minutes,
    })
  }

  const onGripKeyDown = (
    event: ReactKeyboardEvent<HTMLElement>,
    task: Task,
    source: DragSource,
  ) => {
    if (kbd === null || kbd.taskId !== task.id) {
      if (event.key !== " " && event.key !== "Enter") return
      event.preventDefault()
      const start = task.start ?? firstFreeStart(tasks, task.minutes, 9 * 60, task.id) ?? DAY_START
      setKbd({ taskId: task.id, source, start })
      const clash = conflictSentence(conflictTitles(tasks, start, task.minutes, task.id))
      announce(
        `Picked up ${task.title}, ${formatDuration(task.minutes)}. Preview at ${spokenRange(start, task.minutes)}. ${clash || "Free"}. Arrow keys move by 15 minutes, Page Up and Page Down by an hour, Enter places, Escape cancels.`,
      )
      return
    }

    let start = kbd.start
    switch (event.key) {
      case "ArrowUp":
        start -= SLOT_MINUTES
        break
      case "ArrowDown":
        start += SLOT_MINUTES
        break
      case "PageUp":
        start -= 60
        break
      case "PageDown":
        start += 60
        break
      case "Home":
        start = DAY_START
        break
      case "End":
        start = DAY_END
        break
      case "Enter":
      case " ": {
        event.preventDefault()
        const clash = conflictSentence(conflictTitles(tasks, kbd.start, task.minutes, task.id))
        ignoreBlur.current = true
        refocus.current = task.id
        schedule(task.id, kbd.start)
        setRecentId(task.id)
        setKbd(null)
        const verb = source === "inbox" ? "scheduled for" : "moved to"
        announce(`${task.title} ${verb} ${spokenRange(kbd.start, task.minutes)}. ${clash}`.trim())
        return
      }
      case "Escape":
        event.preventDefault()
        setKbd(null)
        announce(`Move cancelled. ${task.title} was not moved.`)
        return
      default:
        return
    }
    event.preventDefault()
    const next = clampStart(start, task.minutes)
    if (next === kbd.start) {
      announce(
        `${spokenRange(next, task.minutes)}. ${next === DAY_START ? "Start of the day." : "End of the day."}`,
      )
      return
    }
    setKbd({ ...kbd, start: next })
    const clash = conflictSentence(conflictTitles(tasks, next, task.minutes, task.id))
    announce(`${spokenRange(next, task.minutes)}. ${clash || "Free"}.`)
  }

  const onGripBlur = (task: Task) => {
    if (ignoreBlur.current || kbd === null || kbd.taskId !== task.id) return
    setKbd(null)
    announce(`Move cancelled. ${task.title} was not moved.`)
  }

  return {
    session,
    live,
    kbd,
    recentId,
    markRecent: setRecentId,
    onPointerDown,
    onGripKeyDown,
    onGripBlur,
  }
}
