"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { DAY_END, DAY_START, SLOT, type Task } from "./data"
import { blockerAt, clampStart, freeFrom, nearestFree } from "./planner"
import { focusTask, type Planner } from "./use-planner"

/** Where a task would land, while it is being moved by pointer or by keyboard. */
export interface Placement {
  readonly task: Task
  /** The start it would get. */
  readonly start: number
  /** The title of the task in the way, when it cannot land here. */
  readonly blocker: string | null
  readonly via: "pointer" | "keys"
  /** Whether the pointer is over the timeline, so that letting go places the task. */
  readonly over: boolean
  /** Whether the pointer is over the list of waiting tasks, so that letting go takes it off the day. */
  readonly overShelf: boolean
}

interface Options {
  readonly planner: Planner
  /**
   * What happens where another task lies: `nearest` slides to a free start close by, `strict` shows
   * what is in the way and refuses the drop.
   */
  readonly rule: "nearest" | "strict"
  /** The minute of the day under a point of the screen, or null outside the timeline. */
  readonly locate: (x: number, y: number) => number | null
  /** The element that scrolls when the pointer nears its edge; without it, the page. */
  readonly scroller?: () => HTMLElement | null
  /** Runs as a move begins, for a vision that has to bring its timeline into view first. */
  readonly onBegin?: () => void
}

interface Drag {
  readonly task: Task
  readonly offset: number
  readonly dx: number
  readonly dy: number
  x: number
  y: number
  active: boolean
}

const THRESHOLD = 5
const LONG_PRESS_MS = 220
const EDGE = 56
/** How far, in minutes, a drop slides to a free slot; past that it is refused where it lies. */
const REACH = 45
const EDGE_SPEED = 9

/** The attribute that marks the list of waiting tasks as a place to drop a scheduled one. */
export const SHELF = { "data-drop": "shelf" } as const

const snap = (minutes: number) => Math.round(minutes / SLOT) * SLOT

/** Moving tasks onto and along the timeline, the same way for a pointer, a finger and the keyboard. */
export function usePlacement({ planner, rule, locate, scroller, onBegin }: Options) {
  const [placement, setPlacement] = useState<Placement | null>(null)
  const drag = useRef<Drag | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const landing = useRef<{ readonly id: string; readonly x: number; readonly y: number } | null>(
    null,
  )
  const returnTo = useRef<HTMLElement | null>(null)

  const { tasks } = planner

  const resolve = (task: Task, wanted: number) => {
    const target = clampStart(snap(wanted), task.duration)
    if (rule === "nearest") {
      const start = nearestFree(tasks, task.id, target, task.duration)
      if (start !== null && Math.abs(start - target) <= REACH) return { start, blocker: null }
    }
    const blocker = blockerAt(tasks, task.id, target, task.duration)
    return { start: target, blocker: blocker?.title ?? null }
  }

  const update = () => {
    const current = drag.current
    if (current === null) return
    if (ghost.current !== null)
      ghost.current.style.transform = `translate3d(${current.x - current.dx}px, ${current.y - current.dy}px, 0)`
    const minutes = locate(current.x, current.y)
    const overShelf =
      minutes === null &&
      current.task.start !== null &&
      document.elementFromPoint(current.x, current.y)?.closest("[data-drop=shelf]") != null
    setPlacement((before) => {
      const next: Placement =
        minutes === null
          ? {
              task: current.task,
              start: before?.start ?? DAY_START,
              blocker: null,
              via: "pointer",
              over: false,
              overShelf,
            }
          : {
              task: current.task,
              ...resolve(current.task, minutes - current.offset),
              via: "pointer",
              over: true,
              overShelf: false,
            }
      return before !== null &&
        before.via === "pointer" &&
        before.start === next.start &&
        before.blocker === next.blocker &&
        before.over === next.over &&
        before.overShelf === next.overShelf
        ? before
        : next
    })
  }

  const cancel = () => {
    setPlacement(null)
    const element = returnTo.current
    requestAnimationFrame(() => {
      if (element?.checkVisibility() === true) element.focus()
      else if (placement !== null) focusTask(placement.task.id)
    })
  }

  // The listeners of a drag live on the window and outlast renders, so they reach the latest
  // closures through this ref.
  const latest = useRef({ update, planner, scroller, placement, cancel: () => undefined as void })
  useLayoutEffect(() => {
    latest.current = { update, planner, scroller, placement, cancel }
  })

  const byKeys = placement?.via === "keys"
  useEffect(() => {
    if (!byKeys) return
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") latest.current.cancel()
    }
    window.addEventListener("keydown", escape)
    return () => window.removeEventListener("keydown", escape)
  }, [byKeys])

  // Safari only lets a touch be kept from scrolling when such a listener exists before the touch.
  useEffect(() => {
    const hold = (event: TouchEvent) => {
      if (drag.current?.active === true && event.cancelable) event.preventDefault()
    }
    window.addEventListener("touchmove", hold, { passive: false })
    return () => window.removeEventListener("touchmove", hold)
  }, [])

  /** Starts a drag from a pointer press on a task; a plain click stays a click. */
  const grab = (
    event: ReactPointerEvent<HTMLElement | SVGElement>,
    task: Task,
    /** How far into the task the pointer took hold, in minutes. */
    offset: number = SLOT / 2,
  ) => {
    if (event.button !== 0 || drag.current !== null || byKeys) return
    const nested = (event.target as Element).closest("button, a, input, [role=checkbox]")
    if (nested !== null && nested !== event.currentTarget && event.currentTarget.contains(nested))
      return
    const box = event.currentTarget.getBoundingClientRect()
    const touch = event.pointerType === "touch"
    const origin = { x: event.clientX, y: event.clientY }
    const current: Drag = {
      task,
      offset,
      // A shape in a drawing has no box of its own, so what is carried centres on the pointer.
      dx: event.currentTarget instanceof SVGElement ? 24 : Math.min(event.clientX - box.left, 240),
      dy: event.currentTarget instanceof SVGElement ? 24 : Math.min(event.clientY - box.top, 120),
      ...origin,
      active: false,
    }
    drag.current = current
    let frame = 0

    const scrollNearEdge = () => {
      const element = latest.current.scroller?.() ?? null
      const area =
        element === null
          ? { left: 0, top: 0, right: 0, bottom: window.innerHeight }
          : element.getBoundingClientRect()
      const push = (position: number, from: number, to: number) =>
        position < from + EDGE ? -1 : position > to - EDGE ? 1 : 0
      const inside =
        element === null ||
        (current.x > area.left - EDGE &&
          current.x < area.right + EDGE &&
          current.y > area.top - EDGE &&
          current.y < area.bottom + EDGE)
      if (inside) {
        const sideways = element !== null && element.scrollWidth > element.clientWidth + 1
        const by = sideways
          ? { left: push(current.x, area.left, area.right) * EDGE_SPEED, top: 0 }
          : { left: 0, top: push(current.y, area.top, area.bottom) * EDGE_SPEED }
        if (by.left !== 0 || by.top !== 0) {
          ;(element ?? window).scrollBy({ ...by, behavior: "instant" })
          latest.current.update()
        }
      }
      frame = requestAnimationFrame(scrollNearEdge)
    }

    const begin = () => {
      current.active = true
      document.documentElement.dataset["dragging"] = ""
      onBegin?.()
      latest.current.update()
      frame = requestAnimationFrame(scrollNearEdge)
    }
    const press = touch ? window.setTimeout(begin, LONG_PRESS_MS) : 0

    const end = () => {
      window.clearTimeout(press)
      cancelAnimationFrame(frame)
      drag.current = null
      delete document.documentElement.dataset["dragging"]
      setPlacement((before) => (before?.via === "pointer" ? null : before))
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", drop)
      window.removeEventListener("pointercancel", end)
      window.removeEventListener("keydown", escape, true)
      window.removeEventListener("contextmenu", quiet)
    }
    const quiet = (menu: Event) => {
      if (touch) menu.preventDefault()
    }
    const swallowClick = () => {
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 50)
    }
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== event.pointerId) return
      current.x = moved.clientX
      current.y = moved.clientY
      if (current.active) return latest.current.update()
      const distance = Math.hypot(moved.clientX - origin.x, moved.clientY - origin.y)
      if (touch && distance > THRESHOLD * 2) return end()
      if (!touch && distance > THRESHOLD) begin()
    }
    const drop = (up: PointerEvent) => {
      if (up.pointerId !== event.pointerId) return
      const was = current.active
      const at = latest.current.placement
      const { x, y, dx, dy } = current
      end()
      if (!was) return
      swallowClick()
      if (at === null || at.via !== "pointer") return
      if (at.over && at.blocker === null) {
        landing.current = { id: task.id, x: x - dx, y: y - dy }
        latest.current.planner.place(at.task, at.start)
      } else if (at.over) {
        latest.current.planner.notify(`It cannot go there: “${at.blocker}” is in the way`)
      } else if (at.overShelf) {
        latest.current.planner.unschedule(at.task)
      }
    }
    const escape = (key: KeyboardEvent) => {
      if (key.key !== "Escape") return
      if (current.active) {
        key.stopPropagation()
        swallowClick()
      }
      end()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", drop)
    window.addEventListener("pointercancel", end)
    window.addEventListener("keydown", escape, true)
    window.addEventListener("contextmenu", quiet)
  }

  /** Starts placing a task by keyboard: a preview appears at the nearest free start. */
  const begin = (task: Task) => {
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    onBegin?.()
    const next = Math.ceil(planner.minute / SLOT) * SLOT
    const start =
      task.start ??
      freeFrom(tasks, task.id, next, task.duration, 1) ??
      nearestFree(tasks, task.id, next, task.duration)
    setPlacement({
      task,
      start: start ?? clampStart(next, task.duration),
      blocker: start === null ? "a full day" : null,
      via: "keys",
      over: true,
      overShelf: false,
    })
  }

  const moveTo = (wanted: number) => {
    if (placement === null) return
    const { task } = placement
    setPlacement({ ...placement, ...resolve(task, wanted) })
  }

  /** Moves the preview by a number of minutes, over what lies in the way when it must. */
  const nudge = (minutes: number) => {
    if (placement === null) return
    const { task, start } = placement
    const wanted = clampStart(start + minutes, task.duration)
    if (rule === "strict") return moveTo(wanted)
    const direction = minutes > 0 ? 1 : -1
    const free = freeFrom(tasks, task.id, wanted, task.duration, direction)
    if (free !== null && wanted !== start) setPlacement({ ...placement, start: free })
  }

  const confirm = () => {
    if (placement === null || placement.blocker !== null) return
    setPlacement(null)
    planner.place(placement.task, placement.start)
    focusTask(placement.task.id)
  }

  /** While a task is placed without dragging, a press on the timeline moves the preview there. */
  const pick = (event: ReactPointerEvent) => {
    if (placement?.via !== "keys") return
    const minutes = locate(event.clientX, event.clientY)
    if (minutes !== null) moveTo(minutes - SLOT / 2)
  }

  /** Gives the element that follows the pointer its first position as it appears. */
  const ghostRef = (element: HTMLElement | null) => {
    ghost.current = element
    const current = drag.current
    if (element !== null && current !== null)
      element.style.transform = `translate3d(${current.x - current.dx}px, ${current.y - current.dy}px, 0)`
  }

  return {
    placement,
    /** The placement when a task would really land on it now. */
    preview: placement !== null && placement.over ? placement : null,
    /** The task under the pointer, drawn by a vision as the thing being carried. */
    carried: placement?.via === "pointer" ? placement.task : null,
    grab,
    begin,
    nudge,
    moveTo,
    confirm,
    cancel,
    pick,
    ghostRef,
    landing,
  }
}

export type Placing = ReturnType<typeof usePlacement>

/** Whether the system asks for less motion. */
export const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * Slides a task from where it was let go to where it landed. It uses the individual `translate`
 * property, so it adds to any transform the element already has.
 */
export function useLanding(
  element: RefObject<HTMLElement | null>,
  id: string,
  start: number,
  landingRef: Placing["landing"],
  options: KeyframeAnimationOptions,
) {
  useLayoutEffect(() => {
    const from = landingRef.current
    const target = element.current
    if (from?.id !== id || target === null) return
    landingRef.current = null
    if (isStill()) return
    const box = target.getBoundingClientRect()
    target.animate(
      [{ translate: `${from.x - box.left}px ${from.y - box.top}px` }, { translate: "0 0" }],
      options,
    )
    // The options are constant in each vision; the animation belongs to a change of the start only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, start])
}

/** The clamped minute of a share of the day, from 0 at its start to 1 at its end. */
export const minuteAt = (share: number) =>
  Math.min(DAY_END, Math.max(DAY_START, DAY_START + share * (DAY_END - DAY_START)))

/** Whether a stretch of an axis can be seen in an element that scrolls along it. */
export const isSeen = (from: number, to: number, scrolled: number, size: number) =>
  to > scrolled + 24 && from < scrolled + size - 24
