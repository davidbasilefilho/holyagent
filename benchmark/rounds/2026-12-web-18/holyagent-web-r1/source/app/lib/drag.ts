"use client"

import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

export interface Point {
  readonly x: number
  readonly y: number
}

/** Where a held task would land: a slot of the day, the list of waiting tasks, or nowhere. */
export type DropTarget =
  | { readonly kind: "slot"; readonly start: number; readonly valid: boolean }
  | { readonly kind: "list" }

export type Source = "list" | "slot"

export interface Dragging {
  readonly id: string
  readonly from: Source
  readonly target: DropTarget | null
  readonly width: number
  readonly height: number
}

interface DragOptions {
  /** Finds the target under the pointer; `grab` is where in the task the pointer took hold. */
  readonly resolve: (id: string, point: Point, grab: Point, from: Source) => DropTarget | null
  readonly onDrop: (id: string, target: DropTarget) => void
  readonly onLift?: (id: string, from: Source) => void
  /** The region that scrolls when a task is held near its edge. */
  readonly scroller?: () => HTMLElement | null
  /** How a dropped task moves from the pointer into its place. */
  readonly settle: { readonly duration: number; readonly easing: string }
  /** Where the ghost is held, when it does not have the shape of the task that was taken up. */
  readonly grip?: (id: string) => Point
}

interface Session {
  readonly id: string
  readonly from: Source
  readonly grab: Point
  readonly size: { readonly width: number; readonly height: number }
  point: Point
  target: DropTarget | null
}

const THRESHOLD = 5
const LONG_PRESS_MS = 260
const EDGE = 56

const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

const sameTarget = (a: DropTarget | null, b: DropTarget | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.kind === b.kind &&
    (a.kind === "list" || (b.kind === "slot" && a.start === b.start && a.valid === b.valid)))

/** Slides an element from an old place on the screen to its present one. */
export const slideFrom = (
  element: Element,
  old: { readonly left: number; readonly top: number },
  { duration, easing }: { readonly duration: number; readonly easing: string },
) => {
  if (isStill()) return
  const now = element.getBoundingClientRect()
  const x = old.left - now.left
  const y = old.top - now.top
  if (Math.abs(x) + Math.abs(y) < 1) return
  element.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], { duration, easing })
}

/**
 * Drags tasks with a mouse, a pen or a finger. A finger holds a moment first, so a swipe still
 * scrolls. The ghost follows the pointer outside React, and the page renders only when the target
 * changes.
 */
export const useDrag = (options: DragOptions) => {
  const [dragging, setDragging] = useState<Dragging | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const latest = useRef(options)
  const session = useRef<Session | null>(null)
  const landing = useRef<{ id: string; left: number; top: number } | null>(null)
  const release = useRef<(() => void) | null>(null)

  useLayoutEffect(() => {
    latest.current = options
  })

  const placeGhost = () => {
    const held = session.current
    const ghost = ghostRef.current
    if (held === null || ghost === null) return
    ghost.style.transform = `translate3d(${held.point.x - held.grab.x}px, ${held.point.y - held.grab.y}px, 0)`
  }

  useLayoutEffect(() => {
    placeGhost()
    const landed = landing.current
    if (dragging !== null || landed === null) return
    landing.current = null
    const element = [...document.querySelectorAll(`[data-settle="${CSS.escape(landed.id)}"]`)].find(
      (candidate) => candidate.checkVisibility(),
    )
    if (element !== undefined) slideFrom(element, landed, latest.current.settle)
  }, [dragging])

  // Once a finger holds a task the page must not scroll under it, which only a listener that was
  // there before the touch began can prevent.
  useEffect(() => {
    const hold = (event: TouchEvent) => {
      if (session.current !== null && event.cancelable) event.preventDefault()
    }
    document.addEventListener("touchmove", hold, { passive: false })
    return () => {
      document.removeEventListener("touchmove", hold)
      release.current?.()
    }
  }, [])

  const update = () => {
    const held = session.current
    if (held === null) return
    placeGhost()
    const target = latest.current.resolve(held.id, held.point, held.grab, held.from)
    if (sameTarget(target, held.target)) return
    held.target = target
    setDragging((last) => (last === null ? last : { ...last, target }))
  }

  const lift = (id: string, from: Source) => (event: ReactPointerEvent<Element>) => {
    if (event.button !== 0 || !event.isPrimary || session.current !== null) return
    release.current?.()
    const source = event.currentTarget.closest("[data-settle]") ?? event.currentTarget
    const isTouch = event.pointerType === "touch"
    const pointer = event.pointerId
    const origin = { x: event.clientX, y: event.clientY }
    let point: Point = origin
    let frame = 0
    let isCarried = false
    let press: number | undefined

    const begin = () => {
      const box = source.getBoundingClientRect()
      session.current = {
        id,
        from,
        grab: latest.current.grip?.(id) ?? {
          x: Math.min(box.width, Math.max(0, origin.x - box.left)),
          y: Math.min(box.height, Math.max(0, origin.y - box.top)),
        },
        size: { width: box.width, height: box.height },
        point,
        target: null,
      }
      document.documentElement.dataset["dragging"] = ""
      window.getSelection()?.removeAllRanges()
      latest.current.onLift?.(id, from)
      setDragging({ id, from, target: null, width: box.width, height: box.height })
      frame = requestAnimationFrame(follow)
    }

    /** Keeps the region scrolling while the task is held near an edge of it. */
    const follow = () => {
      const held = session.current
      if (held === null) return
      const { x, y } = held.point
      const near = (value: number, low: number, high: number) =>
        value < low + EDGE
          ? -Math.min(1, (low + EDGE - value) / EDGE)
          : value > high - EDGE
            ? Math.min(1, (value - high + EDGE) / EDGE)
            : 0
      // Where the page itself is longer than the window, its edges scroll it too.
      const page = near(y, 0, window.innerHeight)
      if (page !== 0) window.scrollBy({ top: page * 10, behavior: "instant" })
      const region = latest.current.scroller?.()
      if (region !== null && region !== undefined) {
        const box = region.getBoundingClientRect()
        if (x > box.left && x < box.right && y > box.top - 8 && y < box.bottom + 8) {
          const sideways = region.scrollWidth > region.clientWidth + 1
          const edge = sideways ? near(x, box.left, box.right) : near(y, box.top, box.bottom)
          // A task taken up near an edge scrolls nothing until it has been carried somewhere.
          isCarried ||= edge === 0 || Math.hypot(x - origin.x, y - origin.y) > EDGE
          if (isCarried && edge !== 0)
            region.scrollBy({
              left: sideways ? edge * 14 : 0,
              top: sideways ? 0 : edge * 14,
              behavior: "instant",
            })
        }
      }
      update()
      frame = requestAnimationFrame(follow)
    }

    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      point = { x: next.clientX, y: next.clientY }
      const held = session.current
      if (held !== null) {
        held.point = point
        placeGhost()
        return
      }
      const far = Math.hypot(point.x - origin.x, point.y - origin.y)
      if (isTouch) {
        if (far > 10) finish()
      } else if (far > THRESHOLD) begin()
    }

    const finish = () => {
      window.clearTimeout(press)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("contextmenu", menu)
      release.current = null
      delete document.documentElement.dataset["dragging"]
      const held = session.current
      session.current = null
      if (held === null) return
      landing.current = { id, left: held.point.x - held.grab.x, top: held.point.y - held.grab.y }
      setDragging(null)
    }

    const up = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      const held = session.current
      if (held !== null) {
        held.point = { x: next.clientX, y: next.clientY }
        // The press that ends a drag is no click on whatever lies under it.
        const swallow = (click: MouseEvent) => {
          click.stopPropagation()
          click.preventDefault()
        }
        window.addEventListener("click", swallow, { capture: true, once: true })
        window.setTimeout(() => window.removeEventListener("click", swallow, true), 0)
        const target = latest.current.resolve(id, held.point, held.grab, from)
        if (target !== null) latest.current.onDrop(id, target)
      }
      finish()
    }
    const cancel = (next: PointerEvent) => {
      if (next.pointerId === pointer) finish()
    }
    const key = (next: KeyboardEvent) => {
      if (next.key !== "Escape" || session.current === null) return
      next.preventDefault()
      next.stopPropagation()
      finish()
    }
    const menu = (next: Event) => {
      if (isTouch) next.preventDefault()
    }

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("keydown", key, true)
    window.addEventListener("contextmenu", menu)
    release.current = finish
    if (isTouch) press = window.setTimeout(begin, LONG_PRESS_MS)
  }

  return { dragging, ghostRef, lift }
}

/** Slides the items of a list to their new places when one joins, leaves or moves. */
export const useShift = (settle: { readonly duration: number; readonly easing: string }) => {
  const list = useRef<HTMLUListElement>(null)
  const places = useRef(new Map<Element, { left: number; top: number }>())
  const { duration, easing } = settle
  useLayoutEffect(() => {
    const parent = list.current
    if (parent === null) return
    const home = parent.getBoundingClientRect()
    const next = new Map<Element, { left: number; top: number }>()
    for (const child of parent.children) {
      const box = child.getBoundingClientRect()
      const moving = child.getAnimations().some((animation) => !(animation instanceof CSSAnimation))
      const old = places.current.get(child)
      // Places are kept relative to the list, so scrolling is no movement.
      const place = moving && old ? old : { left: box.left - home.left, top: box.top - home.top }
      next.set(child, place)
      if (old && !moving && box.width > 0)
        slideFrom(
          child,
          { left: old.left + home.left, top: old.top + home.top },
          { duration, easing },
        )
    }
    places.current = next
  })
  return list
}
