"use client"

import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { Task } from "./data"
import { reducedMotion } from "./parts"

export interface Point {
  readonly x: number
  readonly y: number
}

/** Where a dragged task would land: at a time, possibly a taken one, or back with the waiting. */
export type Spot =
  | { readonly kind: "slot"; readonly start: number; readonly blocker?: Task | undefined }
  | { readonly kind: "tray" }

interface DragOptions {
  /**
   * Turns a point of the screen into a spot. `grab` is where on the task it was held, from 0 to 1,
   * and `from` is the point of the screen the drag began at.
   */
  readonly locate: (point: Point, task: Task, grab: Point, from: Point) => Spot | null
  readonly onDrop: (task: Task, spot: Spot) => void
  /** Runs when a task was pressed and let go without a drag. */
  readonly onTap?: (task: Task) => void
  /** Runs when a drag really starts, so a narrow screen can show the timeline. */
  readonly onPick?: (task: Task) => void
  /** The timeline that scrolls when the pointer nears its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
}

export interface Dragging {
  readonly task: Task
  readonly spot: Spot | null
}

/** Where a dropped task was let go, so it can slide from there into its place. */
export interface DropOrigin extends Point {
  readonly id: string
}

interface Held {
  readonly task: Task
  readonly from: Point
  readonly grab: Point
  readonly touch: boolean
  point: Point
  active: boolean
  spot: Spot | null
  hold: ReturnType<typeof setTimeout> | undefined
  frame: number
}

const THRESHOLD = 5
const HOLD_MS = 260
const EDGE = 56

const sameSpot = (a: Spot | null, b: Spot | null) =>
  a?.kind === b?.kind &&
  (a?.kind !== "slot" || (b?.kind === "slot" && a.start === b.start && a.blocker === b.blocker))

const moveTo = (element: HTMLElement | null, { x, y }: Point) => {
  if (element !== null) element.style.translate = `${x}px ${y}px`
}

/** How fast to scroll when the pointer is `gap` pixels inside an edge. */
const pull = (gap: number) => (gap < EDGE ? Math.ceil((EDGE - Math.max(gap, -20)) / 5) : 0)

/**
 * Dragging with a mouse, a pen or a finger. A finger holds still for a moment first, so a swipe
 * still scrolls the page. The ghost follows the pointer without rendering; React hears only when
 * the spot under it changes.
 */
export const useDrag = (options: DragOptions) => {
  const [dragging, setDragging] = useState<Dragging | null>(null)
  const latest = useRef(options)
  const held = useRef<Held | null>(null)
  const ghost = useRef<HTMLElement | null>(null)
  const origin = useRef<DropOrigin | null>(null)
  const cleanup = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    latest.current = options
  })

  useEffect(() => {
    const hold = (event: TouchEvent) => {
      if (held.current?.active === true) event.preventDefault()
    }
    const menu = (event: Event) => {
      if (held.current?.touch === true) event.preventDefault()
    }
    window.addEventListener("touchmove", hold, { passive: false })
    window.addEventListener("contextmenu", menu)
    return () => {
      window.removeEventListener("touchmove", hold)
      window.removeEventListener("contextmenu", menu)
      cleanup.current?.()
    }
  }, [])

  const drawGhost = () => {
    const point = held.current?.point
    if (point !== undefined) moveTo(ghost.current, point)
  }

  const relocate = () => {
    const now = held.current
    if (now === null || !now.active) return
    const spot = latest.current.locate(now.point, now.task, now.grab, now.from)
    if (sameSpot(spot, now.spot)) return
    now.spot = spot
    setDragging({ task: now.task, spot })
  }

  const autoscroll = () => {
    const now = held.current
    if (now === null || !now.active) return
    const { x, y } = now.point
    const box = latest.current.scroller?.current
    if (box) {
      const rect = box.getBoundingClientRect()
      const inside = x > rect.left && x < rect.right && y > rect.top && y < rect.bottom
      // A box that does not scroll in a direction ignores that part.
      if (inside)
        box.scrollBy({
          left: pull(rect.right - x) - pull(x - rect.left),
          top: pull(rect.bottom - y) - pull(y - rect.top),
          behavior: "instant",
        })
    }
    if (now.touch || document.documentElement.scrollHeight > window.innerHeight)
      window.scrollBy(0, pull(window.innerHeight - y) - pull(y))
    relocate()
    now.frame = requestAnimationFrame(autoscroll)
  }

  const release = () => {
    const now = held.current
    if (now !== null) {
      clearTimeout(now.hold)
      cancelAnimationFrame(now.frame)
    }
    held.current = null
    cleanup.current?.()
    cleanup.current = null
    setDragging(null)
  }

  const activate = () => {
    const now = held.current
    if (now === null || now.active) return
    now.active = true
    setDragging({ task: now.task, spot: null })
    latest.current.onPick?.(now.task)
    now.frame = requestAnimationFrame(autoscroll)
  }

  const listen = () => {
    const move = (event: globalThis.PointerEvent) => {
      const now = held.current
      if (now === null) return
      now.point = { x: event.clientX, y: event.clientY }
      if (!now.active) {
        const distance = Math.hypot(event.clientX - now.from.x, event.clientY - now.from.y)
        if (distance < THRESHOLD) return
        if (now.touch) release()
        else activate()
        return
      }
      drawGhost()
      relocate()
    }
    const up = () => {
      const now = held.current
      if (now?.active === true) {
        const swallow = (event: MouseEvent) => {
          event.stopPropagation()
          event.preventDefault()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60)
        relocate()
        const rect = ghost.current?.getBoundingClientRect()
        origin.current = rect === undefined ? null : { id: now.task.id, x: rect.left, y: rect.top }
        if (now.spot !== null) latest.current.onDrop(now.task, now.spot)
      } else if (now !== null) latest.current.onTap?.(now.task)
      release()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") release()
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", release)
    window.addEventListener("keydown", key)
    cleanup.current = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", release)
      window.removeEventListener("keydown", key)
    }
  }

  return {
    dragging,
    origin,
    /** Goes on the element that follows the pointer: `position: fixed` at the top left corner. */
    ghostRef: (element: HTMLElement | null) => {
      ghost.current = element
      drawGhost()
    },
    /** Goes on the element a task is dragged by. */
    grip: (task: Task) => ({
      "data-grip": "",
      onPointerDown: (event: PointerEvent<HTMLElement | SVGElement>) => {
        if (event.button !== 0 || held.current !== null) return
        if (event.target instanceof Element && event.target.closest("[data-no-drag]") !== null)
          return
        const rect = event.currentTarget.getBoundingClientRect()
        const point = { x: event.clientX, y: event.clientY }
        const touch = event.pointerType !== "mouse"
        held.current = {
          task,
          from: point,
          point,
          touch,
          grab: {
            x: (point.x - rect.left) / Math.max(1, rect.width),
            y: (point.y - rect.top) / Math.max(1, rect.height),
          },
          active: false,
          spot: null,
          hold: touch ? setTimeout(activate, HOLD_MS) : undefined,
          frame: 0,
        }
        listen()
      },
    }),
  }
}

/**
 * Slides every `[data-flip]` element of `root` from where it was to where it is now, each time
 * `key` changes; a dropped one starts from where it was let go. Only transforms animate, so the
 * layout is settled from the first frame.
 */
export const useSettle = (
  root: RefObject<HTMLElement | null>,
  key: string,
  timing: KeyframeAnimationOptions,
  originRef: RefObject<DropOrigin | null>,
) => {
  const seen = useRef(new Map<string, Point>())
  const options = useRef(timing)

  useLayoutEffect(() => {
    const before = seen.current
    const after = new Map<string, Point>()
    const dropped = originRef.current
    originRef.current = null
    for (const element of root.current?.querySelectorAll<HTMLElement>("[data-flip]") ?? []) {
      const id = element.dataset["flip"] ?? ""
      const place = { x: element.offsetLeft, y: element.offsetTop }
      after.set(id, place)
      const was = before.get(id)
      if (reducedMotion()) continue
      const rect = element.getBoundingClientRect()
      const by =
        dropped?.id === id
          ? { x: dropped.x - rect.left, y: dropped.y - rect.top }
          : was === undefined
            ? undefined
            : { x: was.x - place.x, y: was.y - place.y }
      if (by === undefined || (Math.abs(by.x) < 1 && Math.abs(by.y) < 1)) continue
      element.animate(
        [
          { translate: `${by.x}px ${by.y}px`, zIndex: 5 },
          { translate: "0 0", zIndex: 5 },
        ],
        options.current,
      )
    }
    seen.current = after
  }, [key, originRef, root])
}
