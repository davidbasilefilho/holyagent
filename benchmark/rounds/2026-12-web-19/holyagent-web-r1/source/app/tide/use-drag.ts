"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"

import { landing, type Task } from "./model"
import type { Planner } from "./use-planner"

/** The pointer in the window, and where in the dragged item it took hold. */
export interface Point {
  readonly x: number
  readonly y: number
  readonly grabX: number
  readonly grabY: number
}

/** Where the pointer is: over a time on the day, over the place of waiting tasks, or elsewhere. */
export type Spot = number | "shelf" | null

/** How an item moves to its place after it is let go. */
export interface Settling {
  readonly duration: number
  readonly easing: string
}

interface Options {
  readonly planner: Planner
  readonly locate: (point: Point, task: Task) => Spot
  readonly settling: Settling
  /** The scrolling day, which scrolls on by itself when the pointer nears its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly onStart?: (task: Task) => void
  /** Whether a placed item travels from the pointer to its place. */
  readonly travels?: boolean
}

export interface Drag {
  readonly task: Task
  readonly place: { readonly start: number; readonly clash: Task | undefined } | null
  readonly overShelf: boolean
  readonly returning: boolean
}

const MOVE_BEFORE_DRAG = 5
const TOUCH_HOLD_MS = 220
const EDGE = 56

export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

const isClickTarget = (target: EventTarget | null, item: HTMLElement | SVGElement) => {
  const control = target instanceof Element ? target.closest("[data-no-drag]") : null
  return control !== null && item.contains(control)
}

/**
 * Drags tasks with a pointer. The ghost follows the pointer without a render, and the state changes
 * only when the place under the pointer does. A touch starts a drag after a short hold, so a swipe
 * still scrolls.
 */
export const useDrag = ({
  planner,
  locate,
  settling,
  scroller,
  onStart,
  travels = true,
}: Options) => {
  const [drag, setDrag] = useState<Drag | null>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const point = useRef<Point>({ x: 0, y: 0, grabX: 0, grabY: 0 })
  const suppressClick = useRef(false)
  const stopRef = useRef<(() => void) | null>(null)

  const moveGhost = () => {
    const { x, y, grabX, grabY } = point.current
    if (ghost.current !== null)
      ghost.current.style.translate = `${Math.round(x - grabX)}px ${Math.round(y - grabY)}px`
  }

  const refresh = useEffectEvent(() => {
    moveGhost()
    setDrag((before) => {
      if (before === null || before.returning) return before
      const spot = locate(point.current, before.task)
      const place =
        typeof spot === "number"
          ? landing(planner.tasks, before.task.id, before.task.minutes, spot)
          : null
      const overShelf = spot === "shelf"
      return before.overShelf === overShelf &&
        before.place?.start === place?.start &&
        before.place?.clash === place?.clash
        ? before
        : { ...before, place, overShelf }
    })
  })

  const giveBack = useEffectEvent((source: DOMRect) => {
    const element = ghost.current
    if (element === null || prefersStill()) return setDrag(null)
    setDrag((before) => (before === null ? null : { ...before, place: null, returning: true }))
    const flight = element.animate(
      [{ translate: `${source.left}px ${source.top}px`, opacity: 0.4 }],
      { duration: settling.duration, easing: settling.easing, fill: "forwards" },
    )
    flight.addEventListener("finish", () => setDrag(null))
  })

  const drop = useEffectEvent((task: Task, source: DOMRect) => {
    const spot = locate(point.current, task)
    if (spot === "shelf" && task.start !== null) {
      planner.unschedule(task.id)
      return setDrag(null)
    }
    const place =
      typeof spot === "number" ? landing(planner.tasks, task.id, task.minutes, spot) : null
    if (place === null) return giveBack(source)
    if (place.clash !== undefined) {
      planner.say(`${task.title} was not placed: it would overlap ${place.clash.title}`)
      return giveBack(source)
    }
    const from = ghost.current?.getBoundingClientRect()
    flushSync(() => {
      planner.schedule(task.id, place.start)
      setDrag(null)
    })
    if (!travels || from === undefined || prefersStill()) return
    const landed = document.querySelector<HTMLElement>(`[data-block="${task.id}"]`)
    const to = landed?.getBoundingClientRect()
    if (landed === null || to === undefined) return
    landed.animate(
      [
        { translate: `${from.left - to.left}px ${from.top - to.top}px`, zIndex: 5 },
        { translate: "0 0", zIndex: 5 },
      ],
      settling,
    )
  })

  const lift = useEffectEvent((task: Task) => {
    onStart?.(task)
    if (planner.placing !== null) planner.cancelPlacing()
    setDrag({ task, place: null, overShelf: false, returning: false })
  })

  const onPointerDown = (
    task: Task,
    event: ReactPointerEvent<HTMLElement | SVGElement>,
    ghostGrab?: { readonly x: number; readonly y: number },
  ) => {
    const item = event.currentTarget
    if (event.button !== 0 || isClickTarget(event.target, item) || stopRef.current !== null) return
    const source = item.getBoundingClientRect()
    const touch = event.pointerType === "touch"
    const { pointerId } = event
    const from = { x: event.clientX, y: event.clientY }
    const grab = ghostGrab ?? { x: from.x - source.left, y: from.y - source.top }
    point.current = { ...from, grabX: grab.x, grabY: grab.y }
    let active = false
    let frame = 0
    suppressClick.current = false

    const scrollOn = () => {
      frame = requestAnimationFrame(scrollOn)
      const element = scroller?.current
      if (element === null || element === undefined) return
      const box = element.getBoundingClientRect()
      const { x, y } = point.current
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return
      const push = (at: number, low: number, high: number) =>
        at < low + EDGE ? (at - low - EDGE) / 5 : at > high - EDGE ? (at - high + EDGE) / 5 : 0
      const before = element.scrollLeft + element.scrollTop
      if (element.scrollWidth > element.clientWidth + 1)
        element.scrollLeft += push(x, box.left, box.right)
      if (element.scrollHeight > element.clientHeight + 1)
        element.scrollTop += push(y, box.top, box.bottom)
      if (element.scrollLeft + element.scrollTop !== before) refresh()
    }
    const begin = () => {
      active = true
      suppressClick.current = true
      document.documentElement.dataset["dragging"] = ""
      lift(task)
      requestAnimationFrame(refresh)
      frame = requestAnimationFrame(scrollOn)
    }
    const hold = touch ? setTimeout(begin, TOUCH_HOLD_MS) : undefined
    const stop = () => {
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      delete document.documentElement.dataset["dragging"]
      stopRef.current = null
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("contextmenu", menu, true)
      item.removeEventListener("touchmove", hush)
    }
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointerId) return
      point.current = { ...point.current, x: moved.clientX, y: moved.clientY }
      const far = Math.hypot(moved.clientX - from.x, moved.clientY - from.y) > MOVE_BEFORE_DRAG
      if (active) refresh()
      else if (far && touch) stop()
      else if (far) begin()
    }
    const up = (ended: PointerEvent) => {
      if (ended.pointerId !== pointerId) return
      stop()
      if (active) drop(task, source)
      // A click follows the pointer up at once, so the flag need not outlive this turn.
      setTimeout(() => {
        suppressClick.current = false
      }, 0)
    }
    const cancel = () => {
      stop()
      if (active) giveBack(source)
    }
    const key = (pressed: KeyboardEvent) => {
      if (pressed.key !== "Escape" || !active) return
      pressed.stopPropagation()
      cancel()
    }
    const menu = (opened: Event) => {
      if (!touch && !active) return
      opened.preventDefault()
      opened.stopPropagation()
    }
    const hush = (touched: Event) => {
      if (active) touched.preventDefault()
    }
    stopRef.current = stop
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key, true)
    window.addEventListener("contextmenu", menu, true)
    item.addEventListener("touchmove", hush, { passive: false })
  }

  useEffect(() => () => stopRef.current?.(), [])

  /** The handlers that make an item draggable. A drag never counts as a click on the item. */
  const bind = (task: Task, ghostGrab?: { readonly x: number; readonly y: number }) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement | SVGElement>) =>
      onPointerDown(task, event, ghostGrab),
    onClickCapture: (event: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (!suppressClick.current) return
      event.preventDefault()
      event.stopPropagation()
    },
  })

  const placeGhost = (element: HTMLDivElement | null) => {
    ghost.current = element
    moveGhost()
  }

  return { drag, bind, ghost: placeGhost }
}

export type Dragging = ReturnType<typeof useDrag>
