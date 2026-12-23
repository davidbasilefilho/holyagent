import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { DAY_END, DAY_START, STEP, type Task } from "./data"
import { conflictAt, nearestFree, nextFree, firstFree, type Tide } from "./store"
import { clock, length, span, spokenSpan } from "./time"

/**
 * Putting a task on the timeline, by pointer or by keyboard. A pointer lifts a task once it has
 * moved a little (or, on a touch screen, once it has rested on the task), and the task lands where
 * it is let go. The keyboard way opens the same preview as a slider that the arrow keys move.
 * A vision says where its timeline is and which minute lies under a point; everything else, the
 * snapping, the edges, the scrolling and the announcements, is the same for all of them.
 */

export interface Placing {
  readonly id: string
  readonly via: "pointer" | "keys"
  /** Where the task would land, or null while a pointer is not over the timeline. */
  readonly start: number | null
  /** Whether a pointer is over the waiting tasks, where a scheduled task is taken off the day. */
  readonly overShelf: boolean
}

interface Options {
  readonly tide: Tide
  /** Slide to the nearest free start, or stay put and refuse a taken one. */
  readonly policy: "nearest" | "refuse"
  readonly surface: () => HTMLElement | null
  readonly shelf: () => HTMLElement | null
  /** The minute of the day under a point of the screen. */
  readonly minuteAt: (x: number, y: number) => number
  /** What scrolls when a pointer nears its edge. */
  readonly scroller?: () => Element | null
  readonly axis?: "x" | "y"
  /** Called when a task is picked up, such as to bring the timeline into view. */
  readonly onLift?: (id: string, via: Placing["via"]) => void
  /** Called when a task has landed, with the box it was let go in. */
  readonly onLand?: (id: string, from: DOMRect | null) => void
}

interface Drag {
  readonly id: string
  readonly pointerId: number
  readonly touch: boolean
  readonly originX: number
  readonly originY: number
  readonly offsetX: number
  readonly offsetY: number
  readonly grab: number
  x: number
  y: number
  active: boolean
  hold: number | undefined
  frame: number | undefined
}

const TRAVEL = 5
const HOLD_MS = 220
const EDGE = 56

const boxOf = (element: Element) =>
  element === document.scrollingElement
    ? new DOMRect(0, 0, window.innerWidth, window.innerHeight)
    : element.getBoundingClientRect()

const inside = (box: DOMRect, x: number, y: number) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

/** Holds the dragged thing where it was gripped, but never so far off that the pointer leaves it. */
const hang = (element: HTMLElement, { x, y, offsetX, offsetY }: Drag) => {
  const gripX = Math.min(Math.max(offsetX, 8), element.offsetWidth * 0.7)
  const gripY = Math.min(Math.max(offsetY, 8), element.offsetHeight * 0.7)
  element.style.translate = `${x - gripX}px ${y - gripY}px`
}

/** Moves the keyboard focus from a task that is about to go to the one beside it. */
export const leaveTask = (id: string) => {
  const shown = [...document.querySelectorAll<HTMLElement>("[data-focus]")].filter(
    (element) => element.getClientRects().length > 0,
  )
  const place = shown.findIndex((element) => element.dataset["focus"] === id)
  const others = [...shown.slice(place + 1), ...shown.slice(0, Math.max(0, place)).toReversed()]
  const beside = others.find((element) => element.dataset["focus"] !== id)
  if (beside !== undefined) requestAnimationFrame(() => beside.focus())
}

/** Moves the keyboard focus to a task, wherever its vision shows it now. */
export const focusTask = (id: string) => {
  requestAnimationFrame(() => {
    const targets = document.querySelectorAll<HTMLElement>(`[data-focus="${id}"]`)
    for (const target of targets)
      if (target.offsetParent !== null || target.getClientRects().length > 0) {
        target.focus()
        return
      }
  })
}

export const usePlacement = (options: Options) => {
  const { tide, policy } = options
  const [placing, setPlacing] = useState<Placing | null>(null)
  const drag = useRef<Drag | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const latest = useRef(options)
  useEffect(() => {
    latest.current = options
  })

  // While a finger holds a task the page must not scroll. Browsers only honour this from a
  // listener that is there before the touch begins.
  useEffect(() => {
    const hold = (event: Event) => {
      if (drag.current?.active === true && event.cancelable) event.preventDefault()
    }
    const menu = (event: Event) => {
      if (drag.current?.touch === true) event.preventDefault()
    }
    window.addEventListener("touchmove", hold, { passive: false })
    window.addEventListener("contextmenu", menu)
    return () => {
      window.removeEventListener("touchmove", hold)
      window.removeEventListener("contextmenu", menu)
    }
  }, [])

  const task = tide.tasks.find((other) => other.id === placing?.id)
  const blocker =
    placing === null || task === undefined || placing.start === null
      ? undefined
      : conflictAt(tide.tasks, placing.start, task.minutes, task.id)

  const clampStart = (start: number, minutes: number) =>
    Math.min(DAY_END - minutes, Math.max(DAY_START, start))

  const aim = (current: Drag): Placing => {
    const { tide: live, surface, shelf, minuteAt, policy: rule } = latest.current
    const moving = live.tasks.find((other) => other.id === current.id)
    const day = surface()
    const bank = shelf()
    const none: Placing = { id: current.id, via: "pointer", start: null, overShelf: false }
    if (moving === undefined) return none
    if (day !== null && inside(boxOf(day), current.x, current.y)) {
      const raw = minuteAt(current.x, current.y) - current.grab
      const wanted = clampStart(Math.round(raw / STEP) * STEP, moving.minutes)
      const start =
        rule === "nearest" ? nearestFree(live.tasks, moving.minutes, wanted, moving.id) : wanted
      return { ...none, start }
    }
    if (bank !== null && inside(boxOf(bank), current.x, current.y))
      return { ...none, overShelf: true }
    return none
  }

  const follow = () => {
    const current = drag.current
    if (current === null || !current.active) return
    if (ghost.current !== null) hang(ghost.current, current)
    const next = aim(current)
    setPlacing((before) =>
      before !== null &&
      before.id === next.id &&
      before.start === next.start &&
      before.overShelf === next.overShelf
        ? before
        : next,
    )
  }

  /** Scrolls the timeline while the pointer rests near one of its edges. */
  const scroll = () => {
    const current = drag.current
    if (current === null || !current.active) return
    const { scroller, axis = "y", surface } = latest.current
    const element = scroller?.() ?? null
    if (element !== null) {
      const box = boxOf(element)
      const day = surface()
      const [point, low, high] =
        axis === "y" ? [current.y, box.top, box.bottom] : [current.x, box.left, box.right]
      const near = day !== null && inside(boxOf(day), current.x, current.y)
      if (near || element === document.scrollingElement) {
        const speed =
          point < low + EDGE
            ? -Math.min(1, (low + EDGE - point) / EDGE)
            : point > high - EDGE
              ? Math.min(1, (point - high + EDGE) / EDGE)
              : 0
        if (speed !== 0) {
          const by = speed * 11
          if (axis === "y") element.scrollTop += by
          else element.scrollLeft += by
          follow()
        }
      }
    }
    current.frame = requestAnimationFrame(scroll)
  }

  const settleClick = () => {
    // The click that ends a drag belongs to the drag, not to the button it happens on.
    const swallow = (event: Event) => {
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener("click", swallow, { capture: true, once: true })
    window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60)
  }

  const lift = (id: string) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary || drag.current !== null) return
    const moving = tide.tasks.find((other) => other.id === id)
    if (moving === undefined) return
    const source =
      event.target instanceof Element
        ? (event.target.closest("[data-drag]") ?? event.currentTarget)
        : event.currentTarget
    const box = source.getBoundingClientRect()
    const under =
      moving.start === null ? -1 : options.minuteAt(event.clientX, event.clientY) - moving.start
    const current: Drag = {
      id,
      pointerId: event.pointerId,
      touch: event.pointerType === "touch",
      originX: event.clientX,
      originY: event.clientY,
      offsetX: Math.min(event.clientX - box.left, 160),
      offsetY: Math.min(event.clientY - box.top, 60),
      grab: under >= 0 && under <= moving.minutes ? under : Math.min(STEP / 2, moving.minutes / 2),
      x: event.clientX,
      y: event.clientY,
      active: false,
      hold: undefined,
      frame: undefined,
    }
    drag.current = current

    const activate = () => {
      current.active = true
      flushSync(() => {
        latest.current.onLift?.(id, "pointer")
        setPlacing(aim(current))
      })
      document.documentElement.style.cursor = "grabbing"
      follow()
      current.frame = requestAnimationFrame(scroll)
    }

    const finish = () => {
      window.clearTimeout(current.hold)
      if (current.frame !== undefined) cancelAnimationFrame(current.frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancelDrag)
      window.removeEventListener("keydown", escape, { capture: true })
      document.documentElement.style.cursor = ""
      drag.current = null
    }

    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== current.pointerId) return
      current.x = moved.clientX
      current.y = moved.clientY
      if (current.active) {
        moved.preventDefault()
        follow()
        return
      }
      const travel = Math.hypot(current.x - current.originX, current.y - current.originY)
      if (current.touch) {
        // A finger that moves before it has rested is scrolling the page.
        if (travel > TRAVEL * 2) finish()
      } else if (travel > TRAVEL) activate()
    }

    const up = (released: PointerEvent) => {
      if (released.pointerId !== current.pointerId) return
      const wasActive = current.active
      const target = wasActive ? aim(current) : null
      const from = ghost.current?.getBoundingClientRect() ?? null
      finish()
      if (target === null) return
      settleClick()
      const live = latest.current
      flushSync(() => {
        setPlacing(null)
        if (target.start !== null) live.tide.place(id, target.start)
        else if (target.overShelf) live.tide.unschedule(id)
      })
      if (target.start !== null || target.overShelf) live.onLand?.(id, from)
    }

    const cancelDrag = (cancelled: PointerEvent) => {
      if (cancelled.pointerId !== current.pointerId) return
      finish()
      setPlacing(null)
    }

    const escape = (pressed: KeyboardEvent) => {
      if (pressed.key !== "Escape" || !current.active) return
      pressed.preventDefault()
      pressed.stopPropagation()
      finish()
      settleClick()
      setPlacing(null)
    }

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancelDrag)
    window.addEventListener("keydown", escape, { capture: true })
    if (current.touch) current.hold = window.setTimeout(activate, HOLD_MS)
  }

  /** Opens the preview for the keyboard, at the task's own start or the first free one from now. */
  const begin = (id: string) => {
    const moving = tide.tasks.find((other) => other.id === id)
    if (moving === undefined) return
    const start =
      moving.start ??
      firstFree(tide.tasks, moving.minutes, tide.minute, id) ??
      nearestFree(tide.tasks, moving.minutes, tide.minute, id)
    if (start === null) {
      tide.say(`There is no free ${length(moving.minutes)} left in the day for “${moving.title}”.`)
      return
    }
    // An old message would cover the controls of the preview on a small screen.
    tide.dismiss()
    options.onLift?.(id, "keys")
    setPlacing({ id, via: "keys", start, overShelf: false })
  }

  const moveTo = (start: number) =>
    setPlacing((before) => (before === null ? before : { ...before, start }))

  const step = (minutes: number) => {
    if (placing === null || placing.start === null || task === undefined) return
    if (policy === "refuse" || Math.abs(minutes) > STEP) {
      const wanted = clampStart(placing.start + minutes, task.minutes)
      const start =
        policy === "refuse" ? wanted : nearestFree(tide.tasks, task.minutes, wanted, task.id)
      if (start !== null) moveTo(start)
      return
    }
    const start = nextFree(tide.tasks, task.minutes, placing.start, minutes < 0 ? -1 : 1, task.id)
    if (start !== null) moveTo(start)
  }

  const cancel = () => {
    if (placing === null) return
    setPlacing(null)
    if (placing.via === "keys") focusTask(placing.id)
  }

  const commit = () => {
    if (placing === null || placing.start === null || task === undefined) return
    if (blocker !== undefined) {
      tide.say(
        `“${task.title}” overlaps “${blocker.title}” at ${clock(placing.start)}. Choose a free time.`,
      )
      return
    }
    const { id, start } = placing
    const handle = document.querySelector("[data-landing]")?.getBoundingClientRect() ?? null
    flushSync(() => {
      setPlacing(null)
      tide.place(id, start)
    })
    options.onLand?.(id, handle)
    focusTask(id)
  }

  return {
    placing,
    /** The task in hand. */
    task,
    /** The task that is in the way of the preview, in a vision that refuses overlaps. */
    blocker,
    /** For the element that follows the pointer while a task is dragged. */
    ghostRef: (element: HTMLElement | null) => {
      ghost.current = element
      const current = drag.current
      if (element !== null && current !== null) hang(element, current)
    },
    lift,
    begin,
    step,
    moveTo,
    commit,
    cancel,
    /** What the preview says, such as 14:00–14:45. */
    label:
      placing?.start === null || placing?.start === undefined || task === undefined
        ? ""
        : span(placing.start, task.minutes),
    spoken:
      placing?.start === null || placing?.start === undefined || task === undefined
        ? ""
        : `${spokenSpan(placing.start, task.minutes)}${blocker === undefined ? "" : `, overlaps ${blocker.title}`}`,
  }
}

export type Placement = ReturnType<typeof usePlacement>

export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Carries an element that has just moved from the box it was let go in to where it now is. */
export const glideFrom = (
  selector: string,
  from: DOMRect | null,
  timing: KeyframeAnimationOptions,
) => {
  if (from === null || prefersStill()) return
  for (const element of document.querySelectorAll<HTMLElement>(selector)) {
    const to = element.getBoundingClientRect()
    if (to.width === 0) continue
    element.animate(
      { translate: [`${from.left - to.left}px ${from.top - to.top}px`, "0px 0px"] },
      timing,
    )
    return
  }
}

export type { Task }
