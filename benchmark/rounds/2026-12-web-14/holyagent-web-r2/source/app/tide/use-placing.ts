"use client"

import { type PointerEvent as ReactPointerEvent, useEffect, useEffectEvent, useRef } from "react"
import { useState } from "react"

import { DAY_END, DAY_START, STEP, type Task } from "./data"
import { clashAt, clashReason, firstFree, fitToDay, nearestFree, nextFree } from "./state"
import { span } from "./time"
import { afterRender, focusOn, type Tide } from "./use-tide"

/** A task on its way to a place in the day. */
export interface Placing {
  readonly id: string
  /** Whether a pointer carries the task, or the keyboard and the buttons move its preview. */
  readonly by: "pointer" | "keys"
  /** Where it would land, or null while it is away from the day. */
  readonly start: number | null
  /** Why it cannot land there. */
  readonly clash: string | null
  /** Whether letting go here puts it back with the waiting tasks. */
  readonly back: boolean
}

interface Options {
  readonly tide: Tide
  /** `snap` moves the preview to the nearest free slot, `refuse` shows why a taken one is no use. */
  readonly rule: "snap" | "refuse"
  /** The minute of the day under a point of the screen, or null away from the timeline. */
  readonly locate: (x: number, y: number) => number | null
  /** The element that scrolls along the day, and its direction. */
  readonly scroller?: () => HTMLElement | null
  readonly axis?: "x" | "y"
  /** Brings a minute of the day into view. */
  readonly reveal?: (start: number) => void
  /** Called when a task is picked up, before it moves. */
  readonly onLift?: () => void
  readonly onPlaced?: (id: string) => void
}

/** How far a pointer moves before a press becomes a drag, and how long a finger rests first. */
const SLOP = 5
const HOLD_MS = 220
const EDGE = 56

/** Stops the click a browser sends after a drag. */
const swallowClick = () => {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation()
    event.preventDefault()
  }
  window.addEventListener("click", swallow, { capture: true, once: true })
  setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
}

/**
 * Moving a task onto the timeline: dragged with a pointer (after a short hold on a touch screen),
 * or with the keyboard and plain buttons through a preview that moves in quarters of an hour.
 * Elements marked `data-waiting` take a scheduled task back.
 */
export const usePlacing = (options: Options) => {
  const { tide, rule, locate, scroller, axis = "y", reveal, onLift, onPlaced } = options
  const { state } = tide
  const [current, setCurrent] = useState<Placing | null>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const task = state.tasks.find(({ id }) => id === current?.id)

  const settleAt = (moved: Task, wanted: number, by: Placing["by"]): Placing => {
    const start = fitToDay(wanted, moved.minutes)
    const base = { id: moved.id, by, back: false }
    const clash = clashAt(state.tasks, moved, start)
    if (clash === undefined) return { ...base, start, clash: null }
    const free = rule === "snap" ? nearestFree(state.tasks, moved, wanted) : undefined
    return free === undefined
      ? { ...base, start, clash: clashReason(clash) }
      : { ...base, start: free, clash: null }
  }

  const finish = (moved: Task, placing: Placing) => {
    if (placing.back) {
      if (moved.start !== null) tide.unplace(moved)
      setCurrent(null)
      return true
    }
    if (placing.start === null) {
      setCurrent(null)
      return true
    }
    if (placing.clash !== null) {
      tide.say(`${moved.title} does not fit. ${placing.clash}`)
      if (placing.by === "pointer") setCurrent(null)
      return false
    }
    if (placing.start !== moved.start) tide.place(moved, placing.start)
    setCurrent(null)
    onPlaced?.(moved.id)
    return true
  }

  /** Starts a drag from the element that shows the task. */
  const grab = (moved: Task) => (event: ReactPointerEvent<HTMLElement | SVGElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    if (event.target instanceof Element && event.target.closest("[data-no-drag]")) return
    const { pointerId } = event
    const touch = event.pointerType !== "mouse"
    const from = { x: event.clientX, y: event.clientY }
    const point = { ...from }
    const under = locate(from.x, from.y)
    const offset = moved.start === null || under === null ? 0 : under - moved.start
    let placing: Placing | null = null
    let frame = 0

    const update = () => {
      const element = document.elementFromPoint(point.x, point.y)
      const minute = locate(point.x, point.y)
      const next: Placing =
        element?.closest("[data-waiting]") !== null && element !== null
          ? { id: moved.id, by: "pointer", start: null, clash: null, back: true }
          : minute === null
            ? { id: moved.id, by: "pointer", start: null, clash: null, back: false }
            : settleAt(moved, minute - offset, "pointer")
      if (ghost.current !== null)
        ghost.current.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`
      if (
        placing === null ||
        placing.start !== next.start ||
        placing.clash !== next.clash ||
        placing.back !== next.back
      ) {
        placing = next
        setCurrent(next)
      }
    }

    /** Scrolls the day while the pointer rests near its edge. */
    const glide = () => {
      const box = scroller?.()
      if (box !== null && box !== undefined && locate(point.x, point.y) !== null) {
        const rect = box.getBoundingClientRect()
        const [position, low, high] =
          axis === "y" ? [point.y, rect.top, rect.bottom] : [point.x, rect.left, rect.right]
        const speed =
          position < low + EDGE
            ? (position - low - EDGE) / 5
            : position > high - EDGE
              ? (position - high + EDGE) / 5
              : 0
        if (speed !== 0) {
          box.scrollBy({
            [axis === "y" ? "top" : "left"]: Math.max(-14, Math.min(14, speed)),
            behavior: "instant",
          })
          update()
        }
      }
      frame = requestAnimationFrame(glide)
    }

    const lift = () => {
      document.documentElement.dataset["dragging"] = ""
      onLift?.()
      update()
      frame = requestAnimationFrame(glide)
    }

    const end = () => {
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("touchmove", keepStill)
      window.removeEventListener("contextmenu", keepStill)
    }
    const cancel = () => {
      end()
      if (placing !== null) setCurrent(null)
    }
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      point.x = next.clientX
      point.y = next.clientY
      if (placing !== null) update()
      else if (Math.hypot(point.x - from.x, point.y - from.y) > SLOP) {
        if (touch) end()
        else lift()
      }
    }
    const up = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      end()
      if (placing === null) return
      swallowClick()
      finish(moved, placing)
    }
    const key = (next: KeyboardEvent) => {
      if (next.key !== "Escape" || placing === null) return
      next.preventDefault()
      next.stopPropagation()
      swallowClick()
      cancel()
    }
    /** A held finger drags the task, so it must not scroll the page or open a menu. */
    const keepStill = (next: Event) => {
      if (placing !== null || next.type === "contextmenu") next.preventDefault()
    }
    const hold = touch ? setTimeout(lift, HOLD_MS) : undefined

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key, true)
    if (touch) {
      window.addEventListener("touchmove", keepStill, { passive: false })
      window.addEventListener("contextmenu", keepStill)
    }
  }

  /** Moves the preview, which stays on the page until the person puts the task down. */
  const preview = (moved: Task, wanted: number) => {
    const next = settleAt(moved, wanted, "keys")
    setCurrent(next)
    if (next.start !== null) {
      const { start } = next
      afterRender(() => reveal?.(start))
    }
  }

  /** Starts placing without a drag: the preview waits at the first free slot. */
  const begin = (moved: Task) => {
    onLift?.()
    preview(moved, moved.start ?? firstFree(state, moved) ?? DAY_START)
    focusOn("[data-place-here]")
  }

  const nudge = (minutes: number) => {
    if (task === undefined || current === null || current.start === null) return
    const wanted = fitToDay(current.start + minutes, task.minutes)
    const direction = minutes < 0 ? -1 : 1
    preview(
      task,
      rule === "snap" ? (nextFree(state.tasks, task, wanted, direction) ?? current.start) : wanted,
    )
  }

  const moveTo = (minute: number | null) => {
    if (task !== undefined && current?.by === "keys" && minute !== null) preview(task, minute)
  }

  const drop = () => {
    if (task === undefined || current === null) return
    if (finish(task, current)) focusOn(`[data-task="${task.id}"]`)
  }

  const cancel = () => {
    if (current === null) return
    const { id } = current
    setCurrent(null)
    focusOn(`[data-task="${id}"]`)
  }

  const byKeys = current?.by === "keys"
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const moves: Record<string, () => void> = {
      ArrowUp: () => nudge(-STEP),
      ArrowLeft: () => nudge(-STEP),
      ArrowDown: () => nudge(STEP),
      ArrowRight: () => nudge(STEP),
      PageUp: () => nudge(-60),
      PageDown: () => nudge(60),
      Home: () => moveTo(DAY_START),
      End: () => moveTo(DAY_END),
      Escape: cancel,
    }
    const act = moves[event.key]
    if (act === undefined) return
    event.preventDefault()
    act()
  })
  useEffect(() => {
    if (!byKeys) return
    const listen = (event: KeyboardEvent) => onKey(event)
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [byKeys])

  /** The preview in words, for the bar and for screen readers. */
  const words =
    task === undefined || current === null || current.start === null
      ? ""
      : (current.clash ?? span(current.start, task.minutes))

  return {
    current: task === undefined ? null : current,
    task: current === null ? undefined : task,
    byKeys: byKeys && task !== undefined,
    dragging: current?.by === "pointer",
    words,
    ghost,
    grab,
    begin,
    nudge,
    moveTo,
    drop,
    cancel,
  }
}

export type Placer = ReturnType<typeof usePlacing>
