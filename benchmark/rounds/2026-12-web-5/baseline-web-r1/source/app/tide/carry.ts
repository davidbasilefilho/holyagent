import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { Task } from "./data"
import { clashAt, fitsAt, nextFreeStart } from "./planner"
import { clamp, DAY_END, DAY_START, STEP } from "./time"

/** Where a carried task would land: its start, and what stands in the way when it does not fit. */
export interface Spot {
  readonly start: number
  readonly fits: boolean
  readonly clash: Task | null
}

/** A task that is being moved, by pointer or by the keys and buttons of the placement bar. */
export interface Carry {
  readonly task: Task
  readonly by: "pointer" | "keys"
  readonly spot: Spot | null
  /** Whether the pointer is over the list of waiting tasks, so letting go takes it off the day. */
  readonly overWaiting: boolean
  /** The size of the element it was picked up from, for the copy under the pointer. */
  readonly size: { readonly width: number; readonly height: number }
}

interface Options {
  readonly tasks: ReadonlyArray<Task>
  readonly clock: number
  /** `near` offers the nearest free time to the pointer, `exact` the time under it or nothing. */
  readonly match: "near" | "exact"
  /** Which part of a waiting task the pointer holds: its middle or its start. */
  readonly hold: "middle" | "start"
  /** The time of day under a point of the screen in minutes, or null when it is off the day. */
  readonly locate: (x: number, y: number) => number | null
  /** The element holding the waiting tasks: a scheduled task let go over it leaves the day. */
  readonly waitingRef: RefObject<HTMLElement | null>
  /** The element that scrolls through the day, moved along when a task is held at its edge. */
  readonly scrollerRef?: RefObject<HTMLElement | null>
  readonly place: (id: string, start: number) => void
  readonly shelve: (id: string) => void
  /** Told when a task is picked up, so a view that is out of sight can be brought in. */
  readonly onLift?: (by: Carry["by"]) => void
  /** How a task let go by the pointer travels into place; leave it out to have it appear there. */
  readonly landing?: KeyframeAnimationOptions
}

/** How far a pointer moves before a press counts as a drag. */
const SLOP = 5

/** How long a finger rests on a task before it is picked up, so a swipe still scrolls. */
const HOLD_MS = 220

/** The furthest the pointer sits inside the copy it carries, in pixels. */
const HOLD_X = 72
const HOLD_Y = 32

/** The distance from an edge, in pixels, at which holding a task scrolls. */
const EDGE = 56

/** How far from the pointer, in minutes, a free time may be offered instead. */
const REACH = 90

const NO_SIZE = { width: 0, height: 0 }

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

const within = (element: HTMLElement | null | undefined, x: number, y: number) => {
  const box = element?.getBoundingClientRect()
  return box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

const spotAt = (
  tasks: ReadonlyArray<Task>,
  task: Task,
  wanted: number,
  match: Options["match"],
): Spot => {
  const start = clamp(Math.round(wanted / STEP) * STEP, DAY_START, DAY_END - task.duration)
  if (match === "near")
    for (let away = 0; away <= REACH; away += STEP)
      for (const near of wanted >= start
        ? [start + away, start - away]
        : [start - away, start + away])
        if (fitsAt(tasks, task.id, near, task.duration))
          return { start: near, fits: true, clash: null }
  const clash = clashAt(tasks, task.id, start, task.duration)
  return { start, fits: clash === null, clash }
}

/**
 * Moving tasks between the waiting list and the day. A press that travels picks a task up (a finger
 * has to rest on it first), and `begin` picks one up for the placement bar, which moves it by
 * quarter hours. Both end in the same `place`, so a pointer and a keyboard give the same result.
 */
export const useCarry = (options: Options) => {
  const [carry, setCarry] = useState<Carry | null>(null)
  const latest = useRef(options)
  const point = useRef({ x: 0, y: 0 })
  const ghost = useRef<HTMLElement | null>(null)
  const drop = useRef<{ readonly id: string; readonly x: number; readonly y: number } | null>(null)
  const cleanup = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    latest.current = options
  })

  useEffect(() => () => cleanup.current?.(), [])

  // Lets a dropped task travel from where the pointer let it go to where it now is.
  useLayoutEffect(() => {
    const from = drop.current
    if (from === null) return
    drop.current = null
    const { landing } = latest.current
    if (landing === undefined || reducedMotion()) return
    const element = [...document.querySelectorAll<HTMLElement>(`[data-lands="${from.id}"]`)].find(
      (candidate) => candidate.getClientRects().length > 0,
    )
    if (element === undefined) return
    const box = element.getBoundingClientRect()
    element.animate(
      [
        { translate: `${from.x - box.left}px ${from.y - box.top}px`, zIndex: 5 },
        { translate: "0 0", zIndex: 5 },
      ],
      landing,
    )
  }, [options.tasks])

  const moveGhost = () => {
    if (ghost.current !== null)
      ghost.current.style.transform = `translate3d(${point.current.x}px, ${point.current.y}px, 0)`
  }

  /** The copy under the pointer takes this as its ref and is moved without a render. */
  const ghostRef = (element: HTMLElement | null) => {
    ghost.current = element
    moveGhost()
  }

  const press = (event: ReactPointerEvent<Element>, task: Task) => {
    if (event.button !== 0 || !event.isPrimary || carry !== null) return
    const source = event.currentTarget
    const box = source.getBoundingClientRect()
    const from = { x: event.clientX, y: event.clientY }
    // The copy may be smaller than its source, so the pointer keeps to its near corner.
    const offset = {
      x: Math.min(from.x - box.left, HOLD_X),
      y: Math.min(from.y - box.top, HOLD_Y),
    }
    const size = { width: box.width, height: box.height }
    const touch = event.pointerType !== "mouse"
    const at = latest.current.locate(from.x, from.y)
    const grab =
      task.start !== null && at !== null
        ? clamp(at - task.start, 0, task.duration)
        : latest.current.hold === "middle"
          ? task.duration / 2
          : STEP / 2
    const controller = new AbortController()
    const { signal } = controller
    let pointer = from
    let lifted = false
    let result: Pick<Carry, "spot" | "overWaiting"> = { spot: null, overWaiting: false }
    let frame = 0

    const read = () => {
      const { tasks, match, locate, waitingRef } = latest.current
      const minutes = locate(pointer.x, pointer.y)
      const overWaiting = task.start !== null && within(waitingRef.current, pointer.x, pointer.y)
      const spot =
        minutes === null || overWaiting ? null : spotAt(tasks, task, minutes - grab, match)
      if (
        spot?.start !== result.spot?.start ||
        spot?.fits !== result.spot?.fits ||
        overWaiting !== result.overWaiting
      ) {
        result = { spot, overWaiting }
        setCarry((held) => (held === null ? null : { ...held, ...result }))
      }
    }

    const follow = () => {
      point.current = { x: pointer.x - offset.x, y: pointer.y - offset.y }
      moveGhost()
      read()
    }

    const scroll = () => {
      const scroller = latest.current.scrollerRef?.current
      const push = (position: number, low: number, high: number) => {
        const inside = Math.min(EDGE, (high - low) / 4)
        if (position < low + inside) return -Math.ceil((low + inside - position) / 6)
        if (position > high - inside) return Math.ceil((position - high + inside) / 6)
        return 0
      }
      if (within(scroller, pointer.x, pointer.y) && scroller) {
        const edges = scroller.getBoundingClientRect()
        const { scrollLeft, scrollTop } = scroller
        if (scroller.scrollWidth > scroller.clientWidth)
          scroller.scrollLeft += clamp(push(pointer.x, edges.left, edges.right), -14, 14)
        if (scroller.scrollHeight > scroller.clientHeight)
          scroller.scrollTop += clamp(push(pointer.y, edges.top, edges.bottom), -14, 14)
        if (scroller.scrollLeft !== scrollLeft || scroller.scrollTop !== scrollTop) read()
      }
      const page = clamp(push(pointer.y, 0, window.innerHeight), -14, 14)
      if (page !== 0) {
        const before = window.scrollY
        window.scrollBy({ top: page, behavior: "instant" })
        if (window.scrollY !== before) read()
      }
      frame = requestAnimationFrame(scroll)
    }

    const lift = () => {
      lifted = true
      document.documentElement.dataset["carrying"] = ""
      point.current = { x: pointer.x - offset.x, y: pointer.y - offset.y }
      setCarry({ task, by: "pointer", size, ...result })
      latest.current.onLift?.("pointer")
      requestAnimationFrame(() => {
        if (!signal.aborted) follow()
      })
      frame = requestAnimationFrame(scroll)
    }

    const timer = touch ? setTimeout(lift, HOLD_MS) : undefined

    const end = () => {
      controller.abort()
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      cleanup.current = null
      if (!lifted) return
      delete document.documentElement.dataset["carrying"]
      setCarry(null)
      // The press that ends a drag is not a click on what lies under it.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0)
    }
    cleanup.current = end

    window.addEventListener(
      "pointermove",
      (move) => {
        if (move.pointerId !== event.pointerId) return
        pointer = { x: move.clientX, y: move.clientY }
        const travelled = Math.hypot(pointer.x - from.x, pointer.y - from.y)
        if (lifted) follow()
        else if (travelled > SLOP) {
          if (touch) end()
          else lift()
        }
      },
      { signal },
    )
    window.addEventListener(
      "pointerup",
      (up) => {
        if (up.pointerId !== event.pointerId) return
        const { spot, overWaiting } = result
        const wasLifted = lifted
        end()
        if (!wasLifted) return
        if (overWaiting) {
          drop.current = { id: task.id, ...point.current }
          latest.current.shelve(task.id)
        } else if (spot !== null) {
          if (spot.fits && spot.start !== task.start)
            drop.current = { id: task.id, ...point.current }
          if (spot.start !== task.start) latest.current.place(task.id, spot.start)
        }
      },
      { signal },
    )
    window.addEventListener("pointercancel", end, { signal })
    window.addEventListener("contextmenu", (menu) => touch && menu.preventDefault(), { signal })
    window.addEventListener(
      "keydown",
      (key) => {
        if (key.key !== "Escape" || !lifted) return
        key.preventDefault()
        end()
      },
      { signal, capture: true },
    )
    // Once a finger holds a task, moving it moves the task and not the page.
    source.addEventListener(
      "touchmove",
      (move) => {
        if (lifted && move.cancelable) move.preventDefault()
      },
      { signal, passive: false },
    )
  }

  const begin = (task: Task) => {
    const { tasks, clock, onLift } = latest.current
    const start =
      task.start ??
      nextFreeStart(tasks, task.id, task.duration, clock) ??
      Math.floor(clock / 60 / STEP) * STEP
    setCarry({
      task,
      by: "keys",
      size: NO_SIZE,
      overWaiting: false,
      spot: spotAt(tasks, task, start, "exact"),
    })
    onLift?.("keys")
  }

  const nudge = (minutes: number) => {
    if (carry === null || carry.spot === null) return
    const { tasks, match } = latest.current
    const { task, spot } = carry
    const last = DAY_END - task.duration
    let start = clamp(spot.start + minutes, DAY_START, last)
    if (match === "near") {
      const step = Math.sign(minutes) * STEP
      while (start > DAY_START && start < last && !fitsAt(tasks, task.id, start, task.duration))
        start += step
      if (!fitsAt(tasks, task.id, start, task.duration)) return
    }
    setCarry({ ...carry, spot: spotAt(tasks, task, start, "exact") })
  }

  const confirm = () => {
    if (carry === null || carry.spot === null) return
    const { task, spot } = carry
    latest.current.place(task.id, spot.start)
    if (spot.fits) setCarry(null)
  }

  return {
    carry,
    ghostRef,
    press,
    begin,
    nudge,
    confirm,
    cancel: () => setCarry(null),
  }
}

export type Carrying = ReturnType<typeof useCarry>
