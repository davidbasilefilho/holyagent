"use client"

import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { STEP, type Task } from "./data"
import { clampStart, conflictMessage, findConflict, nearestFree, nextFree, snap } from "./plan"
import { duration } from "./time"
import type { Planner } from "./use-planner"

/** Where the pointer is: over the timeline at a minute of the day, over the waiting tasks, or neither. */
export type Place =
  | { readonly over: "timeline"; readonly minute: number }
  | { readonly over: "tray" }
  | null

/** A task on its way to a slot. The timeline draws the slot it would take. */
export interface Placement {
  readonly task: Task
  readonly start: number | null
  readonly over: "timeline" | "tray" | null
  readonly source: "pointer" | "keyboard"
  /** Why the slot cannot be taken, when it cannot. */
  readonly problem: string | null
}

interface Options {
  readonly planner: Planner
  /** Reads the place under a point of the viewport. */
  readonly locate: (x: number, y: number) => Place
  /** Refuse a slot that overlaps instead of taking the nearest free one. */
  readonly strict?: boolean
  /**
   * How the pointer holds a waiting task: where it was pressed, or by its middle, so it lands
   * around the pointer. Held by the middle, its picture hangs beside the pointer, to leave the slot
   * in sight, or is centred on it.
   */
  readonly hold?: "pressed" | "beside" | "middle"
  /** The part of the timeline that scrolls while a task is dragged to its edge. */
  readonly scroller?: () => HTMLElement | null
  /** How a dropped task travels from the pointer to its slot. */
  readonly settle: { readonly duration: number; readonly easing: string }
  /** Called when a task is picked up, for a view that has to come into sight. */
  readonly onPickUp?: () => void
}

/** How far from the pointer, in minutes, a dropped task may find its free slot. */
const REACH = 60
const EDGE = 56
const TOUCH_HOLD_MS = 220
const MOUSE_SLOP = 4
const TOUCH_SLOP = 9

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** How far to scroll this frame when `at` is close to one end of `from`–`to`. */
const edgeSpeed = (at: number, from: number, to: number) => {
  if (at < from + EDGE) return -Math.min(1, (from + EDGE - at) / EDGE) * 14
  if (at > to - EDGE) return Math.min(1, (at - to + EDGE) / EDGE) * 14
  return 0
}

const inside = (rect: DOMRect, x: number, y: number) =>
  x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom

const same = (a: Placement | null, b: Placement | null) =>
  a?.start === b?.start && a?.over === b?.over && a?.problem === b?.problem

/** Swallows the click that a browser sends when a drag ends over the element it began on. */
const swallowClick = () => {
  const stop = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener("click", stop, { capture: true, once: true })
  setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 0)
}

/** Moves the focus to a task wherever it is shown now. */
const focusTask = (id: string) =>
  requestAnimationFrame(() => {
    const targets = [...document.querySelectorAll<HTMLElement>(`[data-focus="${id}"]`)]
    targets.find((target) => target.getClientRects().length > 0)?.focus()
  })

/**
 * Puts tasks on the timeline, with a pointer (drag; on touch, press and hold
 * first) or with the keyboard (pick up, move with the arrow keys, put down). Both routes share one
 * placement, so a vision draws the slot once.
 */
export const usePlacement = (options: Options) => {
  const { planner, strict = false, settle } = options
  const [placement, setPlacement] = useState<Placement | null>(null)
  const latest = useRef(options)
  const ghost = useRef<HTMLElement | null>(null)
  const held = useRef({ x: 0, y: 0, fromY: 0, offsetX: 0, offsetY: 0, width: 0, height: 0 })
  const landing = useRef<{ readonly id: string; readonly rect: DOMRect } | null>(null)
  const cancelDrag = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    latest.current = options
  })

  useEffect(() => () => cancelDrag.current?.(), [])

  // A task that was just dropped travels from the pointer to its slot.
  useLayoutEffect(() => {
    const drop = landing.current
    landing.current = null
    if (!drop || reducedMotion()) return
    const block = document.querySelector<HTMLElement>(`[data-block="${drop.id}"]`)
    if (!block) return
    const rect = block.getBoundingClientRect()
    block.animate(
      [
        { translate: `${drop.rect.left - rect.left}px ${drop.rect.top - rect.top}px` },
        { translate: "0px 0px" },
      ],
      settle,
    )
  }, [planner.tasks, settle])

  // The slot a keyboard move would take stays in sight.
  const keyboardStart = placement?.source === "keyboard" ? placement.start : null
  useEffect(() => {
    if (keyboardStart === null) return
    document.querySelector("[data-preview]")?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: reducedMotion() ? "auto" : "smooth",
    })
  }, [keyboardStart])

  const problemAt = (task: Task, start: number) => {
    const conflict = findConflict(planner.tasks, task.id, start, task.minutes)
    return conflict ? conflictMessage(conflict) : null
  }

  const moveGhost = () => {
    const { x, y, offsetX, offsetY } = held.current
    if (ghost.current)
      ghost.current.style.transform = `translate3d(${x - offsetX}px, ${y - offsetY}px, 0)`
  }

  const drag = (task: Task, grab: number) => {
    let frame = 0
    let current: Placement = { task, start: null, over: null, source: "pointer", problem: null }

    const read = (): Placement => {
      const { planner: plan, locate, strict: refuses = false } = latest.current
      const place = locate(held.current.x, held.current.y)
      const base = { task, source: "pointer" as const, start: null, problem: null }
      if (place === null) return { ...base, over: null }
      if (place.over === "tray") return { ...base, over: "tray" }
      const wanted = clampStart(snap(place.minute - grab), task.minutes)
      if (!refuses) {
        const start = nearestFree(plan.tasks, task.id, task.minutes, wanted, REACH)
        return {
          ...base,
          over: "timeline",
          start: start ?? wanted,
          problem: start === null ? `No room for ${duration(task.minutes)} here.` : null,
        }
      }
      const conflict = findConflict(plan.tasks, task.id, wanted, task.minutes)
      return {
        ...base,
        over: "timeline",
        start: wanted,
        problem: conflict ? conflictMessage(conflict) : null,
      }
    }

    const scroll = () => {
      const { x, y } = held.current
      const scroller = latest.current.scroller?.()
      const rect = scroller?.getBoundingClientRect()
      if (scroller && rect && inside(rect, x, y))
        scroller.scrollBy(
          scroller.scrollWidth > scroller.clientWidth ? edgeSpeed(x, rect.left, rect.right) : 0,
          scroller.scrollHeight > scroller.clientHeight ? edgeSpeed(y, rect.top, rect.bottom) : 0,
        )
      // The page follows only a pointer that is on its way to that edge.
      const speed = edgeSpeed(y, 0, window.innerHeight)
      if (Math.sign(speed) === Math.sign(y - held.current.fromY)) window.scrollBy(0, speed)
    }

    const step = () => {
      scroll()
      moveGhost()
      const next = read()
      if (!same(current, next)) {
        current = next
        setPlacement(next)
      }
      frame = requestAnimationFrame(step)
    }

    const end = (drop: boolean) => {
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      const { planner: plan } = latest.current
      const rect = ghost.current?.getBoundingClientRect()
      setPlacement(null)
      if (!drop) return
      const last = read()
      if (last.problem !== null) plan.refuse(last.problem)
      else if (last.over === "timeline" && last.start !== null) {
        if (rect) landing.current = { id: task.id, rect }
        if (last.start !== task.start) plan.schedule(task, last.start)
      } else if (last.over === "tray" && task.start !== null) plan.unschedule(task)
    }

    document.documentElement.dataset["dragging"] = ""
    setPlacement(current)
    latest.current.onPickUp?.()
    frame = requestAnimationFrame(step)
    return end
  }

  /** Starts a drag from a task's element. A press without a move stays a click. */
  const pick = (event: ReactPointerEvent<Element>, task: Task) => {
    const pressed = event.target instanceof Element ? event.target : null
    if (event.button !== 0 || cancelDrag.current || pressed?.closest("[data-no-drag]")) return
    const { pointerId, clientX, clientY } = event
    const touch = event.pointerType === "touch"
    const rect = event.currentTarget.getBoundingClientRect()
    const place = options.locate(clientX, clientY)
    const grip = options.hold ?? "pressed"
    const grab =
      task.start !== null && place?.over === "timeline"
        ? place.minute - task.start
        : grip === "pressed"
          ? 0
          : task.minutes / 2
    held.current = {
      x: clientX,
      y: clientY,
      fromY: clientY,
      offsetX: grip === "pressed" ? clientX - rect.left : grip === "beside" ? -12 : 0,
      offsetY: grip === "pressed" ? clientY - rect.top : grip === "beside" ? -12 : 0,
      width: rect.width,
      height: rect.height,
    }
    let end: ((drop: boolean) => void) | null = null
    const begin = () => {
      end ??= drag(task, grab)
    }

    const finish = (drop: boolean) => {
      clearTimeout(hold)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key, { capture: true })
      window.removeEventListener("touchmove", keep)
      window.removeEventListener("contextmenu", keep)
      cancelDrag.current = null
      if (!end) return
      if (drop) swallowClick()
      end(drop)
    }
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointerId) return
      const distance = Math.hypot(moved.clientX - clientX, moved.clientY - clientY)
      held.current.x = moved.clientX
      held.current.y = moved.clientY
      if (end) return
      if (!touch && distance > MOUSE_SLOP) begin()
      else if (touch && distance > TOUCH_SLOP) finish(false)
    }
    const up = (lifted: PointerEvent) => {
      if (lifted.pointerId === pointerId) finish(true)
    }
    const cancel = (lost: PointerEvent) => {
      if (lost.pointerId === pointerId) finish(false)
    }
    const key = (pressedKey: KeyboardEvent) => {
      if (pressedKey.key !== "Escape" || !end) return
      pressedKey.preventDefault()
      pressedKey.stopPropagation()
      finish(false)
    }
    // Once a finger holds a task, the page no longer scrolls or opens a menu under it.
    const keep = (prevented: Event) => {
      if (end) prevented.preventDefault()
    }
    const hold = touch ? setTimeout(begin, TOUCH_HOLD_MS) : undefined
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key, { capture: true })
    window.addEventListener("touchmove", keep, { passive: false })
    window.addEventListener("contextmenu", keep)
    cancelDrag.current = () => finish(false)
  }

  return {
    placement,
    pick,
    /** Goes on the element that follows the pointer; it takes the size of what was picked up. */
    ghostRef: (element: HTMLElement | null) => {
      ghost.current = element
      if (!element) return
      element.style.setProperty("--picked-width", `${held.current.width}px`)
      element.style.setProperty("--picked-height", `${held.current.height}px`)
      moveGhost()
    },
    /** Picks a task up for the keyboard, at its own slot or the next free one. */
    pickUp: (task: Task) => {
      const from = Math.ceil(planner.nowMin / STEP) * STEP
      const start =
        task.start ??
        nextFree(planner.tasks, task.id, task.minutes, from) ??
        nearestFree(planner.tasks, task.id, task.minutes, from)
      if (start === null) {
        planner.refuse("No free slot of this length is left today.")
        return
      }
      options.onPickUp?.()
      setPlacement({ task, start, over: "timeline", source: "keyboard", problem: null })
    },
    /** Moves the picked-up task by some minutes; without `strict` it skips over taken slots. */
    nudge: (minutes: number) => {
      if (!placement || placement.start === null) return
      const { task } = placement
      const wanted = clampStart(placement.start + minutes, task.minutes)
      const start = strict
        ? wanted
        : nextFree(planner.tasks, task.id, task.minutes, wanted, minutes > 0 ? 1 : -1)
      if (start === null) return
      setPlacement({ ...placement, start, problem: strict ? problemAt(task, start) : null })
    },
    putDown: () => {
      if (!placement || placement.start === null || placement.problem !== null) return
      setPlacement(null)
      planner.schedule(placement.task, placement.start)
      planner.select(placement.task.id)
      focusTask(placement.task.id)
    },
    cancel: () => {
      if (!placement) return
      setPlacement(null)
      focusTask(placement.task.id)
    },
  }
}

export type PlacementControls = ReturnType<typeof usePlacement>
