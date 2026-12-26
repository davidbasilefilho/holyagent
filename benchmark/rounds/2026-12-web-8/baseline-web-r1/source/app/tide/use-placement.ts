"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"

import type { Task } from "./data"
import { fitToDay, nearestFree, nextFree, quarterOf, reasonAgainst } from "./plan"
import type { Tide } from "./use-tide"

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Where a task would go if it were put down now. */
export interface Landing {
  readonly id: string
  /** The start it would take, or null when it is over nothing it can land on. */
  readonly start: number | null
  /** Why it cannot land at `start`, or null when it can. */
  readonly reason: string | null
  /** Whether it is held over the list of waiting tasks. */
  readonly shelf: boolean
  readonly by: "pointer" | "keys"
}

interface Rect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/** The picture of a task that follows the pointer. */
export interface Ghost {
  readonly task: Task
  readonly rect: Rect
  /** Where the pointer took hold of it. */
  readonly point: { readonly left: number; readonly top: number }
}

export interface PlacementOptions {
  readonly tide: Tide
  /** The minute of the day under a point of the window, or null when the point is off the timeline. */
  readonly minuteAt: (x: number, y: number) => number | null
  /** Whether a point is over the list of waiting tasks. */
  readonly isShelf: (x: number, y: number) => boolean
  /** Moves an outline to the nearest free slot instead of refusing an occupied one. */
  readonly snap?: boolean
  /** Where on a waiting task the pointer holds it, in minutes from its start. */
  readonly holdAt?: (task: Task) => number
  /** The timeline's own scroller, moved along when a task is held near its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** Called as a task is picked up, to bring the timeline into view. */
  readonly onLift?: (by: Landing["by"]) => void
  /** Scrolls the timeline to a start chosen with the keyboard. */
  readonly reveal?: (start: number, minutes: number) => void
  /** Plays the landing on the element that now shows the task. `from` is where it was let go. */
  readonly arrive?: (element: HTMLElement | SVGElement, from: DOMRect | null) => void
}

interface Session {
  readonly task: Task
  readonly pointerId: number
  readonly touch: boolean
  readonly source: HTMLElement | SVGElement
  readonly x: number
  readonly y: number
  px: number
  py: number
  lifted: boolean
  hold: number
  rect: Rect
  wait: ReturnType<typeof setTimeout> | undefined
}

const MOUSE_SLOP = 4
const TOUCH_SLOP = 10
const TOUCH_WAIT = 240
const EDGE = 44

/**
 * Moving tasks onto, along and off the timeline. A pointer drags them (a touch holds first, so the
 * page still scrolls); the keyboard, a tap or a screen reader steps an outline from free slot to
 * free slot and puts the task down. Both show the same {@link Landing}.
 */
export function usePlacement(options: PlacementOptions) {
  const { tide } = options
  const [landing, setLanding] = useState<Landing | null>(null)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const ghostRef = useRef<HTMLDivElement | null>(null)
  const session = useRef<Session | null>(null)
  const frame = useRef(0)

  const update = (next: Landing | null) =>
    setLanding((old) =>
      old !== null &&
      next !== null &&
      old.id === next.id &&
      old.start === next.start &&
      old.reason === next.reason &&
      old.shelf === next.shelf
        ? old
        : next,
    )

  const landingAt = (held: Session): Landing => {
    const { task } = held
    const base = { id: task.id, by: "pointer" as const }
    const minute = options.minuteAt(held.px, held.py)
    if (minute === null)
      return { ...base, start: null, reason: null, shelf: options.isShelf(held.px, held.py) }
    const wanted = fitToDay(minute - held.hold, task.minutes)
    const free = options.snap === true ? nearestFree(tide.tasks, task, wanted, 45) : null
    const start = free ?? wanted
    return {
      ...base,
      start,
      reason: reasonAgainst(tide.tasks, task.id, start, task.minutes),
      shelf: false,
    }
  }

  const moveGhost = (held: Session) => {
    if (ghostRef.current !== null)
      ghostRef.current.style.transform = `translate3d(${held.px - held.x}px, ${held.py - held.y}px, 0)`
  }

  const elementOf = (id: string) => document.querySelector<HTMLElement>(`[data-task="${id}"]`)

  const focusTask = (id: string) => {
    const element = elementOf(id)
    const grip = element?.matches("button") === true ? element : element?.querySelector("button")
    grip?.focus({ preventScroll: true })
  }

  const autoScroll = () => {
    const held = session.current
    if (held?.lifted !== true) return
    const scroller = options.scroller?.current
    const speed = (position: number, from: number, to: number) => {
      if (position < from + EDGE) return -Math.min(12, (from + EDGE - position) / 4)
      if (position > to - EDGE) return Math.min(12, (position - to + EDGE) / 4)
      return 0
    }
    const box = scroller?.getBoundingClientRect()
    const inside =
      box !== undefined &&
      held.px > box.left &&
      held.px < box.right &&
      held.py > box.top - EDGE &&
      held.py < box.bottom + EDGE
    if (scroller && box && inside && options.axis === "x")
      scroller.scrollBy(speed(held.px, box.left, box.right), 0)
    else if (scroller && box && inside) scroller.scrollBy(0, speed(held.py, box.top, box.bottom))
    else window.scrollBy(0, speed(held.py, 0, window.innerHeight))
    update(landingAt(held))
    frame.current = requestAnimationFrame(() => latest.current.autoScroll())
  }

  const lift = (held: Session) => {
    const box = held.source.getBoundingClientRect()
    held.lifted = true
    held.rect = { left: box.left, top: box.top, width: box.width, height: box.height }
    const minute = options.minuteAt(held.x, held.y)
    held.hold =
      held.task.start !== null && minute !== null
        ? Math.min(held.task.minutes, Math.max(0, minute - held.task.start))
        : (options.holdAt?.(held.task) ?? 0)
    flushSync(() => {
      options.onLift?.("pointer")
      setGhost({ task: held.task, rect: held.rect, point: { left: held.x, top: held.y } })
      update(landingAt(held))
    })
    moveGhost(held)
    if (held.touch) navigator.vibrate?.(8)
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => latest.current.autoScroll())
  }

  const release = () => {
    const held = session.current
    clearTimeout(held?.wait)
    cancelAnimationFrame(frame.current)
    session.current = null
    return held
  }

  const clear = () => {
    setGhost(null)
    setLanding(null)
  }

  /** Lets go without moving anything: the picture glides back to where it was taken from. */
  const giveBack = () => {
    const picture = ghostRef.current
    setLanding(null)
    if (picture === null || prefersReducedMotion()) {
      clear()
      return
    }
    const flight = picture.animate([{ transform: "translate3d(0, 0, 0)", opacity: 0.4 }], {
      duration: 180,
      easing: "ease-out",
      fill: "forwards",
    })
    flight.addEventListener("finish", () => {
      if (session.current === null) clear()
    })
  }

  const land = (id: string, start: number, from: DOMRect | null) => {
    let landed = false
    flushSync(() => {
      landed = tide.place(id, start)
      clear()
    })
    const element = elementOf(id)
    if (landed && element !== null && !prefersReducedMotion()) options.arrive?.(element, from)
    return landed
  }

  const onPointerMove = (event: PointerEvent) => {
    const held = session.current
    if (held === null || event.pointerId !== held.pointerId) return
    held.px = event.clientX
    held.py = event.clientY
    if (!held.lifted) {
      const moved = Math.hypot(held.px - held.x, held.py - held.y)
      if (held.touch) {
        if (moved > TOUCH_SLOP) release()
      } else if (moved > MOUSE_SLOP) lift(held)
      return
    }
    moveGhost(held)
    update(landingAt(held))
  }

  const onPointerUp = (event: PointerEvent) => {
    const held = session.current
    if (held === null || event.pointerId !== held.pointerId) return
    release()
    if (!held.lifted) return
    // The click that ends a drag is not a press of the task.
    const swallow = (click: MouseEvent) => {
      click.stopPropagation()
      click.preventDefault()
    }
    window.addEventListener("click", swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)

    const target = landingAt(held)
    const from = ghostRef.current?.getBoundingClientRect() ?? null
    if (target.shelf && held.task.start !== null) {
      flushSync(() => {
        tide.unschedule(held.task.id)
        clear()
      })
      const element = elementOf(held.task.id)
      if (element !== null && !prefersReducedMotion()) options.arrive?.(element, from)
    } else if (target.start !== null && target.reason === null)
      land(held.task.id, target.start, from)
    else {
      if (target.reason !== null) tide.say(target.reason)
      giveBack()
    }
  }

  const onCancel = (event: PointerEvent) => {
    if (session.current?.pointerId !== event.pointerId) return
    if (release()?.lifted === true) giveBack()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || session.current?.lifted !== true) return
    event.preventDefault()
    release()
    giveBack()
  }

  // The window listeners and timers below outlive a render, so they reach the handlers through here.
  const handlers = { autoScroll, lift, onPointerMove, onPointerUp, onCancel, onKeyDown }
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })

  useEffect(() => {
    const move = (event: PointerEvent) => latest.current.onPointerMove(event)
    const up = (event: PointerEvent) => latest.current.onPointerUp(event)
    const cancel = (event: PointerEvent) => latest.current.onCancel(event)
    const key = (event: KeyboardEvent) => latest.current.onKeyDown(event)
    const hold = (event: Event) => {
      if (session.current?.lifted === true) event.preventDefault()
    }
    const menu = (event: Event) => {
      if (session.current?.touch === true) event.preventDefault()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key)
    window.addEventListener("touchmove", hold, { passive: false })
    window.addEventListener("contextmenu", menu)
    return () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key)
      window.removeEventListener("touchmove", hold)
      window.removeEventListener("contextmenu", menu)
      cancelAnimationFrame(frame.current)
    }
  }, [])

  /** The pointer handler of anything a task can be dragged by. */
  const grab = (task: Task, event: ReactPointerEvent<HTMLElement | SVGElement>) => {
    if (event.button !== 0 || !event.isPrimary || session.current !== null) return
    const source = event.currentTarget.closest<HTMLElement>("[data-task]") ?? event.currentTarget
    const held: Session = {
      task,
      pointerId: event.pointerId,
      touch: event.pointerType === "touch",
      source,
      x: event.clientX,
      y: event.clientY,
      px: event.clientX,
      py: event.clientY,
      lifted: false,
      hold: 0,
      rect: { left: 0, top: 0, width: 0, height: 0 },
      wait: undefined,
    }
    session.current = held
    if (held.touch)
      held.wait = setTimeout(() => {
        if (session.current === held && !held.lifted) latest.current.lift(held)
      }, TOUCH_WAIT)
  }

  const step = (id: string, start: number) => {
    const task = tide.find(id)
    if (task === undefined) return
    setLanding({ id, start, reason: null, shelf: false, by: "keys" })
    options.reveal?.(start, task.minutes)
  }

  /** Starts placing a task without a pointer: an outline appears at its slot, or the next free one. */
  const begin = (id: string) => {
    const task = tide.find(id)
    if (task === undefined) return
    const start =
      task.start ?? nextFree(tide.tasks, task, quarterOf(tide.now)) ?? nextFree(tide.tasks, task, 0)
    if (start === null) {
      tide.say(`The day has no free slot of ${task.minutes} minutes`)
      return
    }
    flushSync(() => {
      options.onLift?.("keys")
      setGhost(null)
    })
    step(id, start)
  }

  /** Moves the outline to the next free slot, later or earlier. */
  const nudge = (direction: 1 | -1) => {
    const task = tide.find(landing?.id)
    if (task === undefined || landing === null || landing.start === null) return
    const next = nextFree(tide.tasks, task, landing.start + 15 * direction, direction)
    if (next !== null) step(task.id, next)
  }

  const commit = () => {
    if (landing === null || landing.start === null) return
    const { id, start } = landing
    if (land(id, start, null)) focusTask(id)
  }

  const cancel = () => {
    const id = landing?.id
    flushSync(clear)
    if (id !== undefined) focusTask(id)
  }

  return {
    landing,
    ghost,
    ghostRef,
    grab,
    begin,
    nudge,
    commit,
    cancel,
    focusTask,
    /** The task being placed with the keyboard, for the placement bar. */
    placing: landing?.by === "keys" ? (tide.find(landing.id) ?? null) : null,
    /** The task being dragged. */
    held: ghost?.task.id ?? null,
  }
}

export type Placement = ReturnType<typeof usePlacement>

/** Flies an element from where it was let go to where it now stands. */
export const flyFrom = (
  element: HTMLElement | SVGElement,
  from: DOMRect | null,
  timing: KeyframeAnimationOptions,
) => {
  if (from === null) return
  const to = element.getBoundingClientRect()
  element.animate(
    [
      {
        transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`,
        zIndex: 5,
        opacity: 1,
      },
      { transform: "translate(0, 0)", zIndex: 5, opacity: 1 },
    ],
    timing,
  )
}
