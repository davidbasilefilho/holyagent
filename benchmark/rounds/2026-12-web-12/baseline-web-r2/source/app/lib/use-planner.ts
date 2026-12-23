"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

import {
  blockerAt,
  DAY_END,
  DAY_START,
  lengthText,
  nearestFree,
  nextFree,
  SLOT,
  snapStart,
  type Task,
} from "./tide"
import type { Tide } from "./use-tide"

/** Where a dragged task is: the pointer, and the top left corner of what follows it. */
export interface DragPoint {
  readonly x: number
  readonly y: number
  readonly left: number
  readonly top: number
  readonly from: "list" | "timeline"
  /** Minutes between the task's start and the spot it was taken by (timeline drags only). */
  readonly grabbed: number
}

/** The slot a task would take if it were put down now. */
export interface Preview {
  readonly id: string
  readonly start: number | null
  /** The task in the way, when the vision does not look for a free slot by itself. */
  readonly blocker: Task | null
  readonly mode: "drag" | "keys"
  readonly overList: boolean
}

export interface Ghost {
  readonly id: string
  readonly from: "list" | "timeline"
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

interface PlannerOptions {
  /** The start the pointer asks for, in minutes and unsnapped, or null off the timeline. */
  readonly locate: (point: DragPoint, task: Task) => number | null
  /** Minutes between the start of `task` and the spot `event` takes it by. */
  readonly grabOffset?: (event: ReactPointerEvent<Element>, task: Task) => number
  /** The list of waiting tasks; dropping a scheduled task on it unschedules the task. */
  readonly list: RefObject<HTMLElement | null>
  /** The element that scrolls the timeline, if it does not scroll with the page. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** Refuse a taken slot instead of offering the nearest free one. */
  readonly strict?: boolean
  /** How a dropped task moves from the pointer into its slot. */
  readonly landing?: KeyframeAnimationOptions
  readonly onBegin?: (task: Task, mode: "drag" | "keys") => void
  readonly onPlaced?: (task: Task, start: number) => void
}

export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** The main button of a task, wherever it is shown now. */
export const visibleButton = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-task-button="${id}"]`)].find(
    (button) => button.getClientRects().length > 0,
  ) ?? null

/** Moves the keyboard focus to the main button of a task. */
export const focusTask = (id: string) => requestAnimationFrame(() => visibleButton(id)?.focus())

const TOUCH_HOLD_MS = 220
const MOVE_THRESHOLD = 5
const EDGE = 56

const inside = (element: HTMLElement | null, x: number, y: number) => {
  if (element === null) return false
  const box = element.getBoundingClientRect()
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

/** Whether a point is inside `element`, with some slack around it. */
export const near = (element: HTMLElement | null, x: number, y: number, slack = 0) => {
  if (element === null) return false
  const box = element.getBoundingClientRect()
  return (
    x >= box.left - slack &&
    x <= box.right + slack &&
    y >= box.top - slack &&
    y <= box.bottom + slack
  )
}

const edgePull = (position: number, from: number, to: number) => {
  if (position < from + EDGE) return -Math.min(1, (from + EDGE - position) / EDGE)
  if (position > to - EDGE) return Math.min(1, (position - to + EDGE) / EDGE)
  return 0
}

/**
 * Putting tasks on the timeline, by pointer (drag; a short hold on touch) and by keyboard
 * ("placing": arrow keys move the slot, Enter puts the task there, Escape leaves it be).
 */
export function usePlanner(tide: Tide, options: PlannerOptions) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const cleanup = useRef<(() => void) | null>(null)

  useEffect(() => () => cleanup.current?.(), [])

  const land = (id: string, from: { left: number; top: number }) => {
    const timing = options.landing
    if (timing === undefined || prefersStill()) return
    requestAnimationFrame(() => {
      const element = document.querySelector<HTMLElement>(`[data-landing="${id}"]`)
      if (element === null) return
      const box = element.getBoundingClientRect()
      element.animate(
        [
          { translate: `${from.left - box.left}px ${from.top - box.top}px`, zIndex: 5 },
          { translate: "0 0", zIndex: 5 },
        ],
        timing,
      )
    })
  }

  const grab = (
    event: ReactPointerEvent<HTMLElement | SVGElement>,
    task: Task,
    from: "list" | "timeline",
  ) => {
    if (event.button !== 0 || !event.isPrimary || preview?.mode === "keys") return
    const box = event.currentTarget.getBoundingClientRect()
    const touch = event.pointerType !== "mouse"
    const grabbed = options.grabOffset?.(event, task) ?? 0
    const origin = { x: event.clientX, y: event.clientY }
    const grip = { x: origin.x - box.left, y: origin.y - box.top }
    const pointerId = event.pointerId
    const listeners = new AbortController()
    let last = origin
    let current: Preview | null = null
    let dragging = false
    let frame = 0
    let hold = 0

    const update = () => {
      const left = last.x - grip.x
      const top = last.y - grip.y
      if (ghostRef.current !== null)
        ghostRef.current.style.transform = `translate3d(${left}px, ${top}px, 0)`
      const overList = from === "timeline" && inside(options.list.current, last.x, last.y)
      const wanted = overList
        ? null
        : options.locate({ x: last.x, y: last.y, left, top, from, grabbed }, task)
      const snapped = wanted === null ? null : snapStart(wanted, task.minutes)
      const start =
        snapped === null || options.strict === true
          ? snapped
          : nearestFree(tide.tasks, snapped, task.minutes, task.id)
      const blocker = start === null ? null : blockerAt(tide.tasks, start, task.minutes, task.id)
      if (
        current !== null &&
        current.start === start &&
        current.overList === overList &&
        current.blocker?.id === blocker?.id
      )
        return
      current = { id: task.id, start, blocker, overList, mode: "drag" }
      setPreview(current)
    }

    const pull = () => {
      const own = options.scroller?.current ?? null
      const along = options.axis === "x"
      const scrolls =
        own !== null &&
        (along ? own.scrollWidth > own.clientWidth + 1 : own.scrollHeight > own.clientHeight + 1)
      if (own !== null && scrolls && near(own, last.x, last.y, 8)) {
        const view = own.getBoundingClientRect()
        const speed = along
          ? edgePull(last.x, view.left, view.right)
          : edgePull(last.y, view.top, view.bottom)
        if (speed !== 0) {
          own.scrollBy({ [along ? "left" : "top"]: speed * 12, behavior: "instant" })
          update()
        }
      }
      // A timeline that scrolls sideways leaves up and down to the page, even over the timeline.
      if (!scrolls || along) {
        const speed = edgePull(last.y, 0, window.innerHeight)
        if (speed !== 0) {
          window.scrollBy({ top: speed * 12, behavior: "instant" })
          update()
        }
      }
      frame = requestAnimationFrame(pull)
    }

    const begin = () => {
      dragging = true
      document.documentElement.dataset["dragging"] = ""
      setGhost({
        id: task.id,
        from,
        left: last.x - grip.x,
        top: last.y - grip.y,
        width: box.width,
        height: box.height,
      })
      options.onBegin?.(task, "drag")
      update()
      frame = requestAnimationFrame(pull)
    }

    const end = () => {
      listeners.abort()
      window.clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      cleanup.current = null
      if (!dragging) return
      dragging = false
      setGhost(null)
      setPreview(null)
      // The click that follows the release belongs to the drag, not to the task.
      const swallow = new AbortController()
      window.addEventListener(
        "click",
        (click) => {
          click.stopPropagation()
          click.preventDefault()
        },
        { capture: true, signal: swallow.signal },
      )
      window.setTimeout(() => swallow.abort(), 0)
    }

    const drop = () => {
      const target = current
      const wasDragging = dragging
      end()
      if (!wasDragging || target === null) return
      const spot = { left: last.x - grip.x, top: last.y - grip.y }
      if (target.overList) {
        tide.unschedule(task.id)
        land(task.id, spot)
      } else if (target.blocker !== null) {
        tide.say(`${task.title} does not fit there: ${target.blocker.title} is in the way.`)
      } else if (target.start !== null) {
        tide.schedule(task.id, target.start)
        options.onPlaced?.(task, target.start)
        land(task.id, spot)
      }
    }

    cleanup.current?.()
    cleanup.current = end
    const { signal } = listeners
    window.addEventListener(
      "pointermove",
      (move) => {
        if (move.pointerId !== pointerId) return
        last = { x: move.clientX, y: move.clientY }
        const far = Math.hypot(last.x - origin.x, last.y - origin.y) > MOVE_THRESHOLD
        if (dragging) update()
        else if (far && touch) end()
        else if (far) begin()
      },
      { signal },
    )
    window.addEventListener("pointerup", (up) => up.pointerId === pointerId && drop(), { signal })
    window.addEventListener("pointercancel", (stop) => stop.pointerId === pointerId && end(), {
      signal,
    })
    window.addEventListener("blur", end, { signal })
    window.addEventListener(
      "keydown",
      (key) => {
        if (key.key !== "Escape" || !dragging) return
        key.stopPropagation()
        end()
      },
      { signal, capture: true },
    )
    if (touch) {
      hold = window.setTimeout(begin, TOUCH_HOLD_MS)
      window.addEventListener("contextmenu", (menu) => menu.preventDefault(), { signal })
    }
  }

  // Once a held task is being dragged, a touch must move it and not scroll the page. The browser
  // only honours that from a listener that was there before the touch began.
  useEffect(() => {
    const keepStill = (event: TouchEvent) => {
      if (document.documentElement.dataset["dragging"] !== undefined && event.cancelable)
        event.preventDefault()
    }
    window.addEventListener("touchmove", keepStill, { passive: false })
    return () => window.removeEventListener("touchmove", keepStill)
  }, [])

  const placing = preview?.mode === "keys" ? preview : null
  const placingTask =
    placing === null ? null : (tide.tasks.find((item) => item.id === placing.id) ?? null)

  const showAt = (task: Task, start: number) =>
    setPreview({
      id: task.id,
      start,
      blocker: blockerAt(tide.tasks, start, task.minutes, task.id),
      mode: "keys",
      overList: false,
    })

  const place = (task: Task) => {
    const from = Math.ceil(tide.now / SLOT) * SLOT
    const start =
      task.start ??
      nextFree(tide.tasks, from, task.minutes, task.id) ??
      nearestFree(tide.tasks, from, task.minutes, task.id)
    if (start === null) {
      tide.say(`Today has no gap of ${lengthText(task.minutes)} left.`)
      return
    }
    tide.select(task.id)
    options.onBegin?.(task, "keys")
    showAt(task, start)
  }

  const nudge = (minutes: number) => {
    if (placingTask === null || placing === null || placing.start === null) return
    const wanted = Math.min(
      DAY_END - placingTask.minutes,
      Math.max(DAY_START, placing.start + minutes),
    )
    if (options.strict === true) {
      showAt(placingTask, wanted)
      return
    }
    const step = minutes < 0 ? -SLOT : SLOT
    const free = nextFree(tide.tasks, wanted, placingTask.minutes, placingTask.id, step)
    if (free !== null) showAt(placingTask, free)
  }

  /** Moves the slot being placed to the pointer, for a click on the timeline while placing. */
  const pointAt = (raw: number) => {
    if (placingTask === null) return
    const snapped = snapStart(raw, placingTask.minutes)
    const start =
      options.strict === true
        ? snapped
        : nearestFree(tide.tasks, snapped, placingTask.minutes, placingTask.id)
    if (start !== null) showAt(placingTask, start)
  }

  const cancel = () => {
    if (placingTask === null) return
    setPreview(null)
    focusTask(placingTask.id)
  }

  const commit = () => {
    if (placingTask === null || placing === null || placing.start === null) return
    if (placing.blocker !== null) {
      tide.say(`${placingTask.title} does not fit there: ${placing.blocker.title} is in the way.`)
      return
    }
    setPreview(null)
    tide.schedule(placingTask.id, placing.start)
    options.onPlaced?.(placingTask, placing.start)
    focusTask(placingTask.id)
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const moves: Record<string, number> = {
      ArrowUp: -SLOT,
      ArrowLeft: -SLOT,
      ArrowDown: SLOT,
      ArrowRight: SLOT,
      PageUp: -60,
      PageDown: 60,
      Home: DAY_START - DAY_END,
      End: DAY_END - DAY_START,
    }
    const move = moves[event.key]
    if (move !== undefined) nudge(move)
    else if (event.key === "Escape") cancel()
    else if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) commit()
    else return
    event.preventDefault()
  })

  const isPlacing = placing !== null
  useEffect(() => {
    if (!isPlacing) return
    const listen = (event: KeyboardEvent) => onKey(event)
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [isPlacing])

  return {
    preview,
    ghost,
    ghostRef,
    grab,
    place,
    placing: placingTask === null || placing === null ? null : { ...placing, task: placingTask },
    nudge,
    pointAt,
    commit,
    cancel,
  }
}

export type Planner = ReturnType<typeof usePlanner>
