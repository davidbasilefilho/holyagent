"use client"

import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

/** A pointer position, and the corner of the thing being dragged. */
export interface DragPoint {
  readonly x: number
  readonly y: number
  /** The left and top edges of the dragged copy. */
  readonly left: number
  readonly top: number
}

interface DragOptions {
  /** Called with every move of a dragged task, and when the timeline scrolls under it. */
  readonly onOver: (id: string, point: DragPoint) => void
  /** Called when a task is let go. Gives whether it landed somewhere. */
  readonly onDrop: (id: string, point: DragPoint) => boolean
  readonly onStart?: (id: string) => void
  readonly onCancel: () => void
  /** What tasks are dropped on. When little of it is in view as a drag starts, it is brought there. */
  readonly target?: RefObject<Element | null>
  /** The timeline to scroll when a drag nears its edges, and the way it scrolls. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** How a dropped task moves from the pointer into its place. */
  readonly settle: { readonly duration: number; readonly easing: string }
  /**
   * The size of the dragged copy, when it differs from the element it was picked up from. Such a
   * copy trails the pointer, so the place it points at stays in view.
   */
  readonly ghost?: { readonly width: number; readonly height: number }
}

interface Drag {
  readonly id: string
  readonly width: number
  readonly height: number
}

interface Session {
  readonly id: string
  readonly pointer: number
  readonly originX: number
  readonly originY: number
  offsetX: number
  offsetY: number
  x: number
  y: number
  active: boolean
}

const THRESHOLD = 4
const LONG_PRESS_MS = 220
const EDGE = 56

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Scrolls to an element unless most of it, or a screen full of it, is in view already. */
const reveal = (element: Element) => {
  const { top, bottom, height } = element.getBoundingClientRect()
  const seen = Math.min(window.innerHeight, bottom) - Math.max(0, top)
  if (seen >= Math.min(window.innerHeight, height) * 0.6) return
  element.scrollIntoView({
    block: height > window.innerHeight * 0.8 ? "start" : "center",
    behavior: reducedMotion() ? "auto" : "smooth",
  })
}

/** The part of the page that stands for a task where it rests, to slide it into place. */
export const restSelector = (id: string) => `[data-rest="${id}"]`

/**
 * Dragging of tasks with a mouse, a pen or a finger. A finger holds for a moment first, unless it
 * starts on a `data-grip`, so a list still scrolls under it. The copy that follows the pointer is
 * moved directly, without rendering, so a drag stays smooth; `ghostRef` goes on that copy.
 */
export const useTaskDrag = (options: DragOptions) => {
  const [drag, setDrag] = useState<Drag | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const session = useRef<Session | null>(null)
  const landing = useRef<{
    readonly id: string
    readonly left: number
    readonly top: number
  } | null>(null)
  const latest = useRef(options)

  useLayoutEffect(() => {
    latest.current = options
  })

  const place = () => {
    const current = session.current
    const ghost = ghostRef.current
    if (current === null || ghost === null) return
    ghost.style.transform = `translate3d(${current.x - current.offsetX}px, ${current.y - current.offsetY}px, 0)`
  }

  // The copy is put under the pointer before it is first painted, and a task that was let go
  // slides from where the pointer left it into its place.
  useLayoutEffect(() => {
    place()
    const from = landing.current
    if (drag !== null || from === null) return
    landing.current = null
    if (reducedMotion()) return
    const target = [...document.querySelectorAll<HTMLElement>(restSelector(from.id))].find(
      (element) => element.getClientRects().length > 0,
    )
    if (target === undefined) return
    const box = target.getBoundingClientRect()
    target.animate(
      [
        { translate: `${from.left - box.left}px ${from.top - box.top}px`, zIndex: 5 },
        { translate: "0 0", zIndex: 5 },
      ],
      latest.current.settle,
    )
  })

  // Safari and Chrome stop a scroll from taking over a held drag only through a touch listener
  // that is there before the touch starts.
  useEffect(() => {
    const hold = (event: TouchEvent) => {
      if (session.current?.active === true && event.cancelable) event.preventDefault()
    }
    window.addEventListener("touchmove", hold, { passive: false })
    return () => window.removeEventListener("touchmove", hold)
  }, [])

  const pointOf = (current: Session): DragPoint => ({
    x: current.x,
    y: current.y,
    left: current.x - current.offsetX,
    top: current.y - current.offsetY,
  })

  const grab = (event: PointerEvent<HTMLElement | SVGElement>, id: string) => {
    if (event.button !== 0 || session.current !== null) return
    const origin = event.target instanceof Element ? event.target : null
    if (origin?.closest("[data-no-drag]")) return
    const source = event.currentTarget
    const box = source.getBoundingClientRect()
    const current: Session = {
      id,
      pointer: event.pointerId,
      originX: event.clientX,
      originY: event.clientY,
      offsetX: event.clientX - box.left,
      offsetY: event.clientY - box.top,
      x: event.clientX,
      y: event.clientY,
      active: false,
    }
    session.current = current
    const touch = event.pointerType === "touch" && !origin?.closest("[data-grip]")
    let frame = 0
    let shift = 0
    let press: ReturnType<typeof setTimeout> | undefined

    const scrollAtEdges = () => {
      frame = requestAnimationFrame(scrollAtEdges)
      const { scroller, target, axis = "y" } = latest.current
      const top = target?.current?.getBoundingClientRect().top ?? 0
      if (top !== shift) latest.current.onOver(id, pointOf(current))
      shift = top
      const element = scroller?.current
      const area = element?.getBoundingClientRect()
      const inside =
        element !== null &&
        element !== undefined &&
        area !== undefined &&
        (axis === "y"
          ? element.scrollHeight > element.clientHeight
          : element.scrollWidth > element.clientWidth) &&
        current.x > area.left - 8 &&
        current.x < area.right + 8 &&
        current.y > area.top - 8 &&
        current.y < area.bottom + 8
      // Over the timeline the timeline scrolls; anywhere else the page does.
      const [low, high, value] = !inside
        ? [0, window.innerHeight, current.y]
        : axis === "y"
          ? [Math.max(0, area.top), Math.min(window.innerHeight, area.bottom), current.y]
          : [area.left, area.right, current.x]
      const pull =
        value < low + EDGE
          ? (value - low - EDGE) / EDGE
          : value > high - EDGE
            ? (value - high + EDGE) / EDGE
            : 0
      if (pull === 0) return
      const step = Math.max(-1, Math.min(1, pull)) * 12
      if (!inside) window.scrollBy({ top: step })
      else element.scrollBy(axis === "y" ? { top: step } : { left: step })
      latest.current.onOver(id, pointOf(current))
    }

    const activate = () => {
      current.active = true
      const { ghost } = latest.current
      const size = ghost ?? { width: box.width, height: box.height }
      if (ghost !== undefined) {
        current.offsetX = -14
        current.offsetY = -14
      }
      latest.current.onStart?.(id)
      if (latest.current.target?.current) reveal(latest.current.target.current)
      setDrag({ id, ...size })
      latest.current.onOver(id, pointOf(current))
      frame = requestAnimationFrame(scrollAtEdges)
    }

    const move = (moved: globalThis.PointerEvent) => {
      if (moved.pointerId !== current.pointer) return
      current.x = moved.clientX
      current.y = moved.clientY
      if (current.active) {
        place()
        latest.current.onOver(id, pointOf(current))
        return
      }
      const distance = Math.hypot(current.x - current.originX, current.y - current.originY)
      if (distance < THRESHOLD) return
      if (touch) finish()
      else activate()
    }

    const finish = () => {
      clearTimeout(press)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", escape, true)
      source.removeEventListener("contextmenu", quiet)
      session.current = null
      setDrag(null)
    }

    const up = (lifted: globalThis.PointerEvent) => {
      if (lifted.pointerId !== current.pointer) return
      if (current.active) {
        const point = pointOf(current)
        landing.current = { id, left: point.left, top: point.top }
        latest.current.onDrop(id, point)
        // The press ends in a click on whatever is under the pointer, which is not a choice.
        const swallow = (click: MouseEvent) => {
          click.stopPropagation()
          click.preventDefault()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener("click", swallow, true), 0)
      }
      finish()
    }

    const cancel = () => {
      if (current.active) latest.current.onCancel()
      finish()
    }

    const escape = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || !current.active) return
      key.stopPropagation()
      const point = pointOf(current)
      landing.current = { id, left: point.left, top: point.top }
      cancel()
    }

    const quiet = (menu: Event) => menu.preventDefault()

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", escape, true)
    if (touch) {
      source.addEventListener("contextmenu", quiet)
      press = setTimeout(activate, LONG_PRESS_MS)
    }
  }

  return { drag, ghostRef, grab }
}
