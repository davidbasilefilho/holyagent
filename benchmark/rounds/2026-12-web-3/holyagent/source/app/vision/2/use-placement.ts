"use client"

/**
 * Putting tasks on the band and taking them off again, by pointer drag or by keyboard. One
 * session at a time: it carries the task, where a drop would land and what the screen should show.
 */

import { useEffect, useRef, useState } from "react"
import type { PointerEvent as ReactPointerEvent, RefObject } from "react"

import { DAY_START, SLOT_MINUTES, firstFreeStart, formatDuration, type Task } from "../../tide/data"
import { PPM, bandTarget, describeTarget, minutesAt, sameTarget, type Target } from "./geometry"
import { revealSlot } from "./scroll"

export type Origin = "band" | "shelf"

export interface Session {
  readonly id: string
  readonly via: "pointer" | "keyboard"
  readonly origin: Origin
  readonly title: string
  readonly minutes: number
  readonly target: Target
  /** The last start on the band, so the keyboard can come back from the shelf. */
  readonly lastStart: number
  /** Where the pointer's copy of the task starts, for a pointer session. */
  readonly ghost: {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
  } | null
}

interface Options {
  readonly tasks: readonly Task[]
  /** The element that scrolls sideways. */
  readonly scrollerRef: RefObject<HTMLElement | null>
  /** The visible frame of the band; a drop is a drop on the band when the pointer is over it. */
  readonly bandRef: RefObject<HTMLElement | null>
  readonly shelfRef: RefObject<HTMLElement | null>
  /** The pointer's copy of the task; its position is written straight to the element. */
  readonly ghostRef: RefObject<HTMLElement | null>
  readonly smooth: boolean
  readonly announce: (text: string) => void
  /** A drop (or the keyboard's Enter) put the task at `start`; `shifted` when it had to move clear of another. */
  readonly onPlace: (id: string, start: number, shifted: boolean) => void
  readonly onUnplace: (id: string) => void
  /** The session ended without a change, so focus can return to the task. */
  readonly onCancel: (id: string) => void
}

const HOLD_MS = 260
const DRAG_PX = 5
const EDGE_PX = 72

function inside(rect: DOMRect, x: number, y: number, slack = 0): boolean {
  return (
    x >= rect.left - slack &&
    x <= rect.right + slack &&
    y >= rect.top - slack &&
    y <= rect.bottom + slack
  )
}

export function usePlacement(options: Options) {
  const { tasks, scrollerRef, bandRef, shelfRef, ghostRef, smooth, announce } = options
  const [session, setSession] = useState<Session | null>(null)
  const stopPointer = useRef<(() => void) | null>(null)

  useEffect(() => () => stopPointer.current?.(), [])

  /** Keeps a slot in view while the keyboard moves it. */
  function reveal(start: number, minutes: number) {
    revealSlot(scrollerRef.current, start, minutes, smooth)
  }

  /* ---------- keyboard ---------- */

  function pickUp(id: string, origin: Origin) {
    const task = tasks.find((item) => item.id === id)
    if (!task) return
    stopPointer.current?.()
    const scroller = scrollerRef.current
    const visibleLeft = scroller ? minutesAt(scroller.scrollLeft) : DAY_START
    const raw = task.start ?? firstFreeStart(tasks, task.minutes, visibleLeft + 30, id) ?? DAY_START
    const target = bandTarget(tasks, task, raw)
    const start = target.kind === "band" ? target.start : raw
    setSession({
      id,
      via: "keyboard",
      origin,
      title: task.title,
      minutes: task.minutes,
      target,
      lastStart: start,
      ghost: null,
    })
    reveal(start, task.minutes)
    announce(
      `Picked up ${task.title}, ${formatDuration(task.minutes)}. Preview at ${describeTarget(target, task.minutes)}. ` +
        `Left and right arrows move it by ${SLOT_MINUTES} minutes, with Shift by an hour. ` +
        (origin === "band" ? "Down arrow sends it to the shelf. " : "") +
        `Enter places it, Escape cancels.`,
    )
  }

  /** Moves the keyboard preview by `delta` minutes. */
  function step(delta: number) {
    if (!session || session.via !== "keyboard" || session.target.kind !== "band") return
    const task = tasks.find((item) => item.id === session.id)
    if (!task) return
    const target = bandTarget(tasks, task, session.target.start + delta)
    if (target.kind !== "band") return
    if (target.start === session.target.start) {
      announce(delta < 0 ? "Earliest start of the day" : "Latest start of the day")
      return
    }
    setSession({ ...session, target, lastStart: target.start })
    reveal(target.start, task.minutes)
    announce(describeTarget(target, task.minutes))
  }

  /** Sends the keyboard preview to the shelf, or back to the band. */
  function shelf(toShelf: boolean) {
    if (!session || session.via !== "keyboard") return
    if (toShelf) {
      if (session.origin !== "band" || session.target.kind === "shelf") return
      setSession({ ...session, target: { kind: "shelf" } })
      announce("Over the shelf. Enter takes it off the timeline.")
      return
    }
    if (session.target.kind !== "shelf") return
    const task = tasks.find((item) => item.id === session.id)
    if (!task) return
    const target = bandTarget(tasks, task, session.lastStart)
    setSession({ ...session, target })
    reveal(session.lastStart, task.minutes)
    announce(describeTarget(target, task.minutes))
  }

  function place() {
    if (!session) return
    const { target } = session
    if (target.kind === "shelf") {
      setSession(null)
      options.onUnplace(session.id)
    } else if (target.kind === "band") {
      if (target.landing === null) {
        announce("No free room for this task on the timeline. Move the preview or press Escape.")
        return
      }
      setSession(null)
      options.onPlace(session.id, target.landing, target.landing !== target.start)
    }
  }

  function cancel() {
    if (!session) return
    const { id, title } = session
    setSession(null)
    announce(`Cancelled. ${title} stays where it was.`)
    options.onCancel(id)
  }

  /* ---------- pointer ---------- */

  function startPointer(event: ReactPointerEvent<HTMLElement>, id: string, origin: Origin) {
    if (event.button !== 0 || !event.isPrimary) return
    const found = tasks.find((item) => item.id === id)
    if (!found) return
    // Closures below are function declarations, which keep no narrowing; this const does.
    const task: Task = found
    stopPointer.current?.()
    if (session) setSession(null)

    const rect = event.currentTarget.getBoundingClientRect()
    const grabX = event.clientX - rect.left
    const grabY = event.clientY - rect.top
    const touch = event.pointerType === "touch"
    const pointer = { x: event.clientX, y: event.clientY }
    const blockPx = task.minutes * PPM
    // Where on the block the pointer holds it: where it was grabbed, or the middle for a chip.
    const anchor = origin === "band" ? Math.min(grabX, blockPx) : blockPx / 2

    let active = false
    let frame = 0
    let timer = 0
    let current: Target = { kind: "none" }

    function compute(): Target {
      const band = bandRef.current?.getBoundingClientRect()
      const scroller = scrollerRef.current
      const shelfRect = shelfRef.current?.getBoundingClientRect()
      if (shelfRect && inside(shelfRect, pointer.x, pointer.y)) {
        return origin === "band" ? { kind: "shelf" } : { kind: "none" }
      }
      if (band && scroller && inside(band, pointer.x, pointer.y, 16)) {
        const contentX = pointer.x - scroller.getBoundingClientRect().left + scroller.scrollLeft
        return bandTarget(tasks, task, minutesAt(contentX - anchor))
      }
      return { kind: "none" }
    }

    function tick() {
      frame = requestAnimationFrame(tick)
      const band = bandRef.current?.getBoundingClientRect()
      const scroller = scrollerRef.current
      if (band && scroller && pointer.y >= band.top - 48 && pointer.y <= band.bottom + 48) {
        if (pointer.x < band.left + EDGE_PX) {
          scroller.scrollLeft -= Math.min(26, 3 + (band.left + EDGE_PX - pointer.x) / 3)
        } else if (pointer.x > band.right - EDGE_PX) {
          scroller.scrollLeft += Math.min(26, 3 + (pointer.x - (band.right - EDGE_PX)) / 3)
        }
      }
      if (pointer.y < 56) window.scrollBy(0, -Math.ceil((56 - pointer.y) / 4))
      else if (pointer.y > window.innerHeight - 56) {
        window.scrollBy(0, Math.ceil((pointer.y - (window.innerHeight - 56)) / 4))
      }
      const ghost = ghostRef.current
      if (ghost)
        ghost.style.transform = `translate3d(${pointer.x - grabX}px, ${pointer.y - grabY}px, 0)`
      const next = compute()
      if (!sameTarget(current, next)) {
        current = next
        setSession((prev) =>
          prev
            ? {
                ...prev,
                target: next,
                lastStart: next.kind === "band" ? next.start : prev.lastStart,
              }
            : prev,
        )
      }
    }

    const blockScroll = (touchEvent: TouchEvent) => {
      if (touchEvent.cancelable) touchEvent.preventDefault()
    }

    function begin() {
      active = true
      current = compute()
      setSession({
        id,
        via: "pointer",
        origin,
        title: task.title,
        minutes: task.minutes,
        target: current,
        lastStart: task.start ?? DAY_START,
        ghost: {
          x: pointer.x - grabX,
          y: pointer.y - grabY,
          width: rect.width,
          height: rect.height,
        },
      })
      if (touch) window.addEventListener("touchmove", blockScroll, { passive: false })
      frame = requestAnimationFrame(tick)
    }

    function stop() {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onAbort)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("touchmove", blockScroll)
      stopPointer.current = null
    }

    function onMove(moveEvent: PointerEvent) {
      if (moveEvent.pointerId !== event.pointerId) return
      pointer.x = moveEvent.clientX
      pointer.y = moveEvent.clientY
      if (active) return
      const moved = Math.hypot(pointer.x - event.clientX, pointer.y - event.clientY)
      if (touch) {
        // A finger that moves before the hold is scrolling, not dragging.
        if (moved > 8) stop()
      } else if (moved > DRAG_PX) {
        begin()
      }
    }

    function onUp(upEvent: PointerEvent) {
      if (upEvent.pointerId !== event.pointerId) return
      const landed = current
      const wasActive = active
      stop()
      if (!wasActive) return
      setSession(null)
      if (landed.kind === "shelf") options.onUnplace(id)
      else if (landed.kind === "band") {
        if (landed.landing === null) {
          announce(`No free room for ${task.title} on the timeline.`)
          options.onCancel(id)
        } else options.onPlace(id, landed.landing, landed.landing !== landed.start)
      } else options.onCancel(id)
    }

    function onAbort() {
      const wasActive = active
      stop()
      if (wasActive) {
        setSession(null)
        options.onCancel(id)
      }
    }

    function onKey(keyEvent: KeyboardEvent) {
      if (keyEvent.key !== "Escape" || !active) return
      stop()
      setSession(null)
      announce(`Drag cancelled. ${task.title} stays where it was.`)
      options.onCancel(id)
    }

    stopPointer.current = stop
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onAbort)
    window.addEventListener("keydown", onKey)
    if (touch) timer = window.setTimeout(begin, HOLD_MS)
  }

  return { session, startPointer, pickUp, step, shelf, place, cancel }
}
