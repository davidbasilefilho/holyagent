import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { Task } from "./data"
import { type Flight, flyFrom } from "./motion"

/** A point of the page, as pointer events give it. */
export interface Point {
  readonly x: number
  readonly y: number
}

/** A task on its way: where it would land, or null while the pointer is over no free place. */
export interface Drag {
  readonly task: Task
  readonly start: number | null
  /** Whether letting go here puts a scheduled task back with the waiting ones. */
  readonly overShelf: boolean
}

interface Options {
  /**
   * The start a task would get at a point, or null off the timeline. `grab` is how far into the
   * dragged element the pointer took hold of it.
   */
  readonly locate: (task: Task, point: Point, grab: Point) => number | null
  readonly onDrop: (task: Task, start: number) => void
  /** Puts a scheduled task back with the waiting ones, when it is dropped on the shelf. */
  readonly onShelve?: (task: Task) => void
  readonly shelf?: RefObject<HTMLElement | null>
  /** The timeline's scrolling box, which scrolls by itself while a task is held at its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  /** How much of the window's foot a fixed panel covers, where the page scrolls by itself too. */
  readonly pageFoot?: () => number
  readonly onBegin?: (task: Task) => void
  /** Where in the ghost a waiting task is held; a scheduled one keeps the place it was taken by. */
  readonly hold?: Point
  readonly flight: Flight
}

const THRESHOLD = 5
const LONG_PRESS_MS = 320
const EDGE = 48
const EDGE_SPEED = 12

const isInside = (element: HTMLElement | null | undefined, { x, y }: Point) => {
  if (element === null || element === undefined) return false
  const box = element.getBoundingClientRect()
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

/** How fast a box scrolls along one axis while a point is near one of its ends. */
const edgeSpeed = (at: number, low: number, high: number) => {
  if (at < low - EDGE || at > high + EDGE) return 0
  if (at < low + EDGE) return -EDGE_SPEED * Math.min(1, (low + EDGE - at) / EDGE)
  if (at > high - EDGE) return EDGE_SPEED * Math.min(1, (at - high + EDGE) / EDGE)
  return 0
}

/**
 * Dragging a task with a mouse, a pen or a finger. A mouse drags a task from anywhere on it; a
 * finger from its `data-grip`, or from anywhere after a long press, so a swipe still scrolls. The
 * ghost follows the pointer without a render, and Escape puts everything back.
 */
export const useTaskDrag = (options: Options) => {
  const [drag, setDrag] = useState<Drag | null>(null)
  const latest = useRef(options)
  const ghost = useRef<HTMLDivElement>(null)
  const position = useRef<Point>({ x: 0, y: 0 })
  const abandon = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    latest.current = options
  })
  const place = () => {
    const { x, y } = position.current
    if (ghost.current !== null) ghost.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
  }
  const draggedId = drag?.task.id
  useLayoutEffect(place, [draggedId])
  useEffect(() => () => abandon.current?.(), [])

  const begin = (event: PointerEvent<Element>, task: Task) => {
    if (event.button !== 0 || !event.isPrimary || abandon.current !== null) return
    const pressed = event.target as Element
    if (pressed.closest("[data-nodrag]") !== null) return
    const { pointerId } = event
    const isMouse = event.pointerType === "mouse"
    const needsHold = !isMouse && pressed.closest("[data-grip]") === null
    const origin = { x: event.clientX, y: event.clientY }
    const box = event.currentTarget.getBoundingClientRect()
    const grab =
      task.start === null && options.hold !== undefined
        ? options.hold
        : { x: origin.x - box.left, y: origin.y - box.top }
    let point = origin
    let isActive = false
    let landing: Pick<Drag, "start" | "overShelf"> = { start: null, overShelf: false }
    let frame = 0

    const settle = () => {
      const { locate, shelf } = latest.current
      const overShelf = task.start !== null && isInside(shelf?.current, point)
      const start = overShelf ? null : locate(task, point, grab)
      if (start === landing.start && overShelf === landing.overShelf) return
      landing = { start, overShelf }
      setDrag({ task, ...landing })
    }
    const follow = () => {
      position.current = { x: point.x - grab.x, y: point.y - grab.y }
      place()
      settle()
    }
    /** Scrolls a box while the pointer is near one of its ends, and says whether it did. */
    const nudge = (box: Element, edges: Omit<DOMRectReadOnly, "toJSON" | "x" | "y">) => {
      const isNear =
        point.x > edges.left - EDGE &&
        point.x < edges.right + EDGE &&
        point.y > edges.top - EDGE &&
        point.y < edges.bottom + EDGE
      if (!isNear) return false
      const before = box.scrollLeft + box.scrollTop
      box.scrollBy({
        left: box.scrollWidth > box.clientWidth ? edgeSpeed(point.x, edges.left, edges.right) : 0,
        top: box.scrollHeight > box.clientHeight ? edgeSpeed(point.y, edges.top, edges.bottom) : 0,
        behavior: "instant",
      })
      return box.scrollLeft + box.scrollTop !== before
    }
    const scrollAtEdge = () => {
      const { scroller, pageFoot } = latest.current
      const box = scroller?.current
      const page = document.documentElement
      const bottom = window.innerHeight - (pageFoot?.() ?? 0)
      const hasScrolled =
        (box !== null && box !== undefined && nudge(box, box.getBoundingClientRect())) ||
        nudge(page, {
          left: 0,
          top: 0,
          right: page.clientWidth,
          bottom,
          width: page.clientWidth,
          height: bottom,
        })
      if (hasScrolled) settle()
      frame = requestAnimationFrame(scrollAtEdge)
    }
    const activate = () => {
      isActive = true
      document.body.setPointerCapture(pointerId)
      document.documentElement.dataset["dragging"] = ""
      position.current = { x: point.x - grab.x, y: point.y - grab.y }
      setDrag({ task, ...landing })
      latest.current.onBegin?.(task)
      frame = requestAnimationFrame(scrollAtEdge)
    }
    const press = needsHold ? setTimeout(activate, LONG_PRESS_MS) : undefined

    const finish = () => {
      clearTimeout(press)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("touchmove", hold)
      window.removeEventListener("contextmenu", quiet)
      delete document.documentElement.dataset["dragging"]
      abandon.current = null
      setDrag(null)
    }
    const cancel = () => {
      const from = ghost.current?.getBoundingClientRect()
      const wasActive = isActive
      finish()
      if (wasActive) flyFrom(task.id, from, latest.current.flight)
    }
    const move = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== pointerId) return
      point = { x: next.clientX, y: next.clientY }
      const distance = Math.hypot(point.x - origin.x, point.y - origin.y)
      if (!isActive) {
        if (distance < THRESHOLD) return
        // A finger that moves before the press is long enough is scrolling.
        if (needsHold) return finish()
        activate()
      }
      follow()
    }
    const up = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== pointerId) return
      if (!isActive) return finish()
      const from = ghost.current?.getBoundingClientRect()
      const { onDrop, onShelve, flight } = latest.current
      // The press that ends a drag is not a click on what lies under it.
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, true), 0)
      finish()
      if (landing.overShelf) onShelve?.(task)
      else if (landing.start !== null) onDrop(task, landing.start)
      flyFrom(task.id, from, flight)
    }
    const swallow = (click: MouseEvent) => {
      click.preventDefault()
      click.stopPropagation()
    }
    const key = (pressedKey: KeyboardEvent) => {
      if (pressedKey.key !== "Escape") return
      pressedKey.preventDefault()
      pressedKey.stopPropagation()
      cancel()
    }
    const hold = (touch: TouchEvent) => {
      if (isActive && touch.cancelable) touch.preventDefault()
    }
    const quiet = (menu: Event) => menu.preventDefault()

    abandon.current = finish
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key, true)
    window.addEventListener("touchmove", hold, { passive: false })
    if (!isMouse) window.addEventListener("contextmenu", quiet)
  }

  /** What makes an element that shows a task draggable. */
  const dragProps = (task: Task) => ({
    onPointerDown: (event: PointerEvent<Element>) => begin(event, task),
  })
  return { drag, ghost, dragProps }
}
