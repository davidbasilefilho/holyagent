"use client"

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

/**
 * Dragging a task with a pointer. A mouse or pen drags after a few pixels, a finger after a short
 * hold, so a list still scrolls under a finger. The dragged ghost follows the pointer outside of
 * React, and React only renders when the target under it changes.
 */

export interface DragPoint {
  /** The pointer, in viewport pixels. */
  readonly x: number
  readonly y: number
  /** The top left corner of the dragged ghost, in viewport pixels. */
  readonly left: number
  readonly top: number
}

interface Options<Target> {
  /** What a drop at this point would do, or null when it would do nothing. */
  readonly locate: (point: DragPoint, id: string) => Target | null
  readonly onStart?: (id: string) => void
  readonly onDrop: (id: string, target: Target | null) => void
  readonly onCancel?: (id: string) => void
  /** The scrolling area that moves along when the pointer nears its edge. */
  readonly scroller?: RefObject<HTMLElement | null>
  readonly axis?: "x" | "y"
  /** How a dropped task travels from the ghost to its place. */
  readonly settle?: KeyframeAnimationOptions
}

export interface Drag<Target> {
  readonly id: string
  readonly target: Target | null
  readonly width: number
  readonly height: number
}

const MOUSE_SLOP = 5
const TOUCH_SLOP = 10
const HOLD_MS = 280
const EDGE = 56

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Finds the element that shows a task and is on screen: its `data-box`, else its `data-task`. */
const taskElement = (id: string) =>
  ["data-box", "data-task"]
    .flatMap((name) => [...document.querySelectorAll<HTMLElement>(`[${name}="${CSS.escape(id)}"]`)])
    .find((element) => element.getClientRects().length > 0)

export const useTaskDrag = <Target>(options: Options<Target>) => {
  const [drag, setDrag] = useState<Drag<Target> | null>(null)
  const latest = useRef(options)
  const corner = useRef({ left: 0, top: 0 })
  const ghost = useRef<HTMLElement | null>(null)
  const dropped = useRef<{ id: string; left: number; top: number } | null>(null)
  const abort = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    latest.current = options
  })

  useEffect(() => () => abort.current?.(), [])

  // Once the drop has rendered, the task glides from where the ghost was to where it now is.
  useLayoutEffect(() => {
    const from = dropped.current
    const settle = latest.current.settle
    if (drag !== null || from === null) return
    dropped.current = null
    const element = taskElement(from.id)
    if (element === undefined || settle === undefined || prefersReducedMotion()) return
    const to = element.getBoundingClientRect()
    element.animate(
      [
        { translate: `${from.left - to.left}px ${from.top - to.top}px`, zIndex: 5 },
        { translate: "0px 0px", zIndex: 5 },
      ],
      settle,
    )
  }, [drag])

  const place = () => {
    if (ghost.current !== null)
      ghost.current.style.transform = `translate3d(${corner.current.left}px, ${corner.current.top}px, 0)`
  }

  const ghostRef = useCallback((element: HTMLElement | null) => {
    ghost.current = element
    if (element !== null)
      element.style.transform = `translate3d(${corner.current.left}px, ${corner.current.top}px, 0)`
  }, [])

  /**
   * The press that may become a drag. `corner` holds a ghost of another size than its source by
   * its top left corner; `exact` holds a block at the very point it was grabbed.
   */
  const begin = (event: ReactPointerEvent<Element>, id: string, hold: "corner" | "exact") => {
    if (event.button !== 0 || !event.isPrimary) return
    abort.current?.()
    const touch = event.pointerType === "touch"
    const box = event.currentTarget.getBoundingClientRect()
    const origin = { x: event.clientX, y: event.clientY }
    const grab =
      hold === "exact" ? { x: origin.x - box.left, y: origin.y - box.top } : { x: 18, y: 14 }
    let pointer = origin
    let live = false
    let frame = 0
    let key = ""

    const update = () => {
      corner.current = { left: pointer.x - grab.x, top: pointer.y - grab.y }
      place()
      const target = latest.current.locate({ ...pointer, ...corner.current }, id)
      const next = JSON.stringify(target)
      if (next === key) return
      key = next
      setDrag({ id, target, width: box.width, height: box.height })
    }

    const scroll = () => {
      frame = requestAnimationFrame(scroll)
      const element = latest.current.scroller?.current
      if (element === null || element === undefined) return
      const area = element.getBoundingClientRect()
      if (
        pointer.x < area.left ||
        pointer.x > area.right ||
        pointer.y < area.top - EDGE ||
        pointer.y > area.bottom + EDGE
      )
        return
      const horizontal = latest.current.axis === "x"
      const position = horizontal ? pointer.x : pointer.y
      const low = (horizontal ? area.left : area.top) + EDGE
      const high = (horizontal ? area.right : area.bottom) - EDGE
      const push = position < low ? position - low : position > high ? position - high : 0
      if (push === 0) return
      element.scrollBy(horizontal ? push / 5 : 0, horizontal ? 0 : push / 5)
      update()
    }

    const lift = () => {
      live = true
      latest.current.onStart?.(id)
      document.documentElement.style.cursor = "grabbing"
      update()
      frame = requestAnimationFrame(scroll)
    }

    const timeout = touch ? setTimeout(lift, HOLD_MS) : undefined

    const finish = () => {
      clearTimeout(timeout)
      cancelAnimationFrame(frame)
      document.documentElement.style.cursor = ""
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", escape, true)
      window.removeEventListener("touchmove", hush)
      window.removeEventListener("contextmenu", hush)
      abort.current = null
    }

    const swallowClick = () => {
      const swallow = (click: MouseEvent) => {
        click.stopPropagation()
        click.preventDefault()
      }
      window.addEventListener("click", swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener("click", swallow, true), 0)
    }

    const cancel = () => {
      finish()
      if (!live) return
      latest.current.onCancel?.(id)
      setDrag(null)
    }

    const move = (event: PointerEvent) => {
      if (!event.isPrimary) return
      pointer = { x: event.clientX, y: event.clientY }
      if (live) return update()
      const far = Math.hypot(pointer.x - origin.x, pointer.y - origin.y)
      if (touch ? far > TOUCH_SLOP : far > MOUSE_SLOP) {
        if (touch) finish()
        else lift()
      }
    }

    const up = () => {
      finish()
      if (!live) return
      swallowClick()
      dropped.current = { id, ...corner.current }
      latest.current.onDrop(id, latest.current.locate({ ...pointer, ...corner.current }, id))
      setDrag(null)
    }

    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !live) return
      event.preventDefault()
      event.stopPropagation()
      swallowClick()
      cancel()
    }

    const hush = (event: Event) => {
      if (live || (touch && event.type === "contextmenu")) event.preventDefault()
    }

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", escape, true)
    window.addEventListener("touchmove", hush, { passive: false })
    window.addEventListener("contextmenu", hush)
    abort.current = cancel
  }

  return { drag, ghostRef, begin }
}
