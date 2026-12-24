import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { type Move, slideFrom } from "./motion"

interface Point {
  readonly x: number
  readonly y: number
}

/** Where the dragged task is: the pointer, and the box of the copy that follows it. */
export interface Held extends Point {
  readonly left: number
  readonly top: number
}

interface DragOptions {
  /** The start (minutes after midnight) the task would take here, or null away from the day. */
  readonly locate: (held: Held, id: string) => number | null
  /** Told when a task leaves its place. */
  readonly lift?: () => void
  /** Lands the task and says whether it stayed. */
  readonly drop: (id: string, start: number) => boolean
  /** The region that scrolls while the pointer rests near one of its edges. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** How a dropped task moves from the pointer into its slot. */
  readonly landing: Move
}

interface Drag {
  readonly id: string
  readonly start: number | null
}

interface Session {
  readonly id: string
  readonly origin: Point
  readonly grab: Point
  point: Point
  active: boolean
  start: number | null
  hold: ReturnType<typeof setTimeout> | undefined
  frame: number
}

const MOUSE_SLOP = 4
const TOUCH_SLOP = 8
const TOUCH_HOLD_MS = 220
const EDGE = 56

const startsControl = (event: ReactPointerEvent) =>
  event.target instanceof Element && event.target.closest("[data-nodrag]") !== null

/**
 * Drags tasks with a mouse, a pen or a finger. A finger holds a task for a moment first, so a swipe
 * still scrolls the list it starts on. The vision draws `ghostRef`, the copy that follows the
 * pointer, and it moves outside React, so only a change of slot renders.
 */
export const useTaskDrag = (options: DragOptions) => {
  const [drag, setDrag] = useState<Drag | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const session = useRef<Session | null>(null)
  const landed = useRef<{ readonly id: string; readonly from: DOMRect } | null>(null)
  const pressed = useRef(false)
  const latest = useRef(options)
  const release = useRef<() => void>(undefined)

  useLayoutEffect(() => {
    latest.current = options
  })

  const held = (current: Session): Held => {
    const ghost = ghostRef.current
    const width = ghost?.offsetWidth ?? 0
    const height = ghost?.offsetHeight ?? 0
    return {
      ...current.point,
      left: current.point.x - Math.min(current.grab.x, Math.max(16, width - 16)),
      top: current.point.y - Math.min(current.grab.y, Math.max(8, height - 8)),
    }
  }

  const follow = () => {
    const current = session.current
    if (current === null || !current.active) return
    const place = held(current)
    if (ghostRef.current !== null)
      ghostRef.current.style.transform = `translate3d(${place.left}px, ${place.top}px, 0)`
    const start = latest.current.locate(place, current.id)
    if (start !== current.start) {
      current.start = start
      setDrag({ id: current.id, start })
    }
  }

  useLayoutEffect(() => {
    if (drag !== null) {
      follow()
      return
    }
    const drop = landed.current
    if (drop === null) return
    landed.current = null
    const block = document.querySelector(`[data-block="${drop.id}"]`)
    if (block === null) return
    const box = block.getBoundingClientRect()
    slideFrom(block, drop.from.left - box.left, drop.from.top - box.top, latest.current.landing)
  }, [drag])

  useEffect(() => {
    const holdScroll = (event: TouchEvent) => {
      if (session.current?.active === true && event.cancelable) event.preventDefault()
    }
    window.addEventListener("touchmove", holdScroll, { passive: false })
    return () => {
      window.removeEventListener("touchmove", holdScroll)
      release.current?.()
    }
  }, [])

  const scrollAtEdge = () => {
    const current = session.current
    if (current === null) return
    current.frame = requestAnimationFrame(scrollAtEdge)
    const region = latest.current.scroller?.current
    if (region === null || region === undefined) return
    const box = region.getBoundingClientRect()
    const { x, y } = current.point
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return
    const across = latest.current.axis === "x"
    const before = across ? x - box.left : y - box.top
    const after = across ? box.right - x : box.bottom - y
    const speed = before < EDGE ? (before - EDGE) / 5 : after < EDGE ? (EDGE - after) / 5 : 0
    if (speed === 0) return
    region.scrollBy(across ? { left: speed } : { top: speed })
    follow()
  }

  const begin = (event: ReactPointerEvent<Element>, id: string) => {
    pressed.current = false
    if (event.button !== 0 || !event.isPrimary || session.current !== null || startsControl(event))
      return
    const box = event.currentTarget.getBoundingClientRect()
    const point = { x: event.clientX, y: event.clientY }
    const touch = event.pointerType === "touch"
    const current: Session = {
      id,
      origin: point,
      grab: { x: point.x - box.left, y: point.y - box.top },
      point,
      active: false,
      start: null,
      hold: undefined,
      frame: 0,
    }
    session.current = current

    const activate = () => {
      current.active = true
      pressed.current = true
      document.documentElement.dataset["dragging"] = ""
      setDrag({ id, start: null })
      latest.current.lift?.()
      current.frame = requestAnimationFrame(scrollAtEdge)
    }
    const end = () => {
      clearTimeout(current.hold)
      cancelAnimationFrame(current.frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", end)
      window.removeEventListener("keydown", key, true)
      delete document.documentElement.dataset["dragging"]
      session.current = null
      release.current = undefined
      if (!current.active) return
      setDrag(null)
      // The browser sends the click of a drag, if any, before this.
      setTimeout(() => {
        pressed.current = false
      }, 0)
    }
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== event.pointerId) return
      current.point = { x: moved.clientX, y: moved.clientY }
      if (current.active) {
        follow()
        return
      }
      const distance = Math.hypot(
        current.point.x - current.origin.x,
        current.point.y - current.origin.y,
      )
      if (touch && distance > TOUCH_SLOP) end()
      if (!touch && distance > MOUSE_SLOP) activate()
    }
    const up = (lifted: PointerEvent) => {
      if (lifted.pointerId !== event.pointerId) return
      const from = ghostRef.current?.getBoundingClientRect()
      if (current.active && current.start !== null && latest.current.drop(id, current.start))
        if (from !== undefined) landed.current = { id, from }
      end()
    }
    const key = (typed: KeyboardEvent) => {
      if (typed.key !== "Escape" || !current.active) return
      typed.preventDefault()
      typed.stopPropagation()
      end()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", end)
    window.addEventListener("keydown", key, true)
    release.current = end
    if (touch) current.hold = setTimeout(activate, TOUCH_HOLD_MS)
  }

  return {
    drag,
    ghostRef,
    /** The props that make an element a handle of the task `id`. */
    handle: (id: string) => ({
      onPointerDown: (event: ReactPointerEvent<Element>) => begin(event, id),
      // The click that ends a drag is not a press of the element it started on.
      onClickCapture: (event: ReactMouseEvent) => {
        if (!pressed.current) return
        pressed.current = false
        event.preventDefault()
        event.stopPropagation()
      },
      onContextMenu: (event: ReactMouseEvent) => {
        if (session.current !== null) event.preventDefault()
      },
    }),
  }
}
