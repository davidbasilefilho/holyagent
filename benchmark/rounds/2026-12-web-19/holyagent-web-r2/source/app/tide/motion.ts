import { type RefObject, useLayoutEffect, useRef } from "react"

/** How a vision moves: its length and its curve. */
export interface Move {
  readonly duration: number
  readonly easing: string
}

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** Moves an element that is already in its new place from where it was, unless motion is reduced. */
export const slideFrom = (element: Element, x: number, y: number, move: Move) => {
  if (reducedMotion() || (Math.abs(x) < 1 && Math.abs(y) < 1)) return undefined
  return element.animate(
    [{ transform: `translate(${x}px, ${y}px)` }, { transform: "translate(0, 0)" }],
    move,
  )
}

interface Place {
  readonly top?: number
  readonly left?: number
}

/** Scrolls a region smoothly, or at once when motion is reduced. */
export const scrollRegion = (region: HTMLElement | null, to: Place) =>
  region?.scrollTo({ ...to, behavior: reducedMotion() ? "instant" : "smooth" })

/** Opens a region at a place of its content, once, before it is first painted. */
export const useOpenAt = (
  region: RefObject<HTMLElement | null>,
  place: (region: HTMLElement) => Place,
) => {
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current || region.current === null) return
    opened.current = true
    region.current.scrollTo({ ...place(region.current), behavior: "instant" })
  })
}

/** Scrolls a region just enough to show the stretch `from`–`to` of its content, with some room. */
export const reveal = (
  region: HTMLElement | null,
  axis: "x" | "y",
  from: number,
  to: number,
  room = 48,
) => {
  if (region === null) return
  const across = axis === "x"
  const start = across ? region.scrollLeft : region.scrollTop
  const size = across ? region.clientWidth : region.clientHeight
  const goal =
    from - room < start ? from - room : to + room > start + size ? to + room - size : start
  if (goal !== start) scrollRegion(region, across ? { left: goal } : { top: goal })
}

/**
 * Slides the items of a list (its `[data-item]` elements) to their new places when `items`, the
 * order of the list as one string, changes: the gap an item leaves closes instead of jumping.
 */
export const useShift = (list: RefObject<HTMLElement | null>, items: string, move: Move) => {
  const places = useRef(new Map<string, { readonly x: number; readonly y: number }>())
  const shown = useRef(items)
  useLayoutEffect(() => {
    const next = new Map<string, { readonly x: number; readonly y: number }>()
    for (const element of list.current?.querySelectorAll<HTMLElement>("[data-item]") ?? []) {
      const id = element.dataset["item"] ?? ""
      const place = { x: element.offsetLeft, y: element.offsetTop }
      const last = places.current.get(id)
      if (shown.current !== items && last !== undefined)
        slideFrom(element, last.x - place.x, last.y - place.y, move)
      next.set(id, place)
    }
    places.current = next
    shown.current = items
  })
}
