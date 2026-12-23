"use client"

import { type RefObject, useLayoutEffect, useRef } from "react"

/** Whether the person asked for less motion. Read at the moment something would move. */
export const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

export interface Timing {
  readonly duration: number
  readonly easing: string
}

/** Moves an element from where it was to where it is now. */
export const glideFrom = (element: Element, from: DOMRect, timing: Timing) => {
  if (lessMotion()) return
  const to = element.getBoundingClientRect()
  const x = from.left - to.left
  const y = from.top - to.top
  if (Math.abs(x) < 1 && Math.abs(y) < 1) return
  element.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], timing)
}

/**
 * Lets the items of a list glide to their new places when one joins, leaves or moves. An item is
 * any child of the container that has a `data-flip` key; `signature` changes when the order does.
 */
export function useListGlide(
  container: RefObject<HTMLElement | null>,
  signature: string,
  { duration, easing }: Timing,
) {
  const places = useRef(new Map<string, { readonly x: number; readonly y: number }>())
  useLayoutEffect(() => {
    const root = container.current
    if (root === null) return
    const next = new Map<string, { readonly x: number; readonly y: number }>()
    for (const item of root.querySelectorAll<HTMLElement>("[data-flip]")) {
      const key = item.dataset["flip"] ?? ""
      const place = { x: item.offsetLeft, y: item.offsetTop }
      const before = places.current.get(key)
      next.set(key, place)
      if (before === undefined || lessMotion()) continue
      const x = before.x - place.x
      const y = before.y - place.y
      if (x !== 0 || y !== 0)
        item.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], { duration, easing })
    }
    places.current = next
  }, [container, signature, duration, easing])
}

/** Scrolls smoothly, or at once when the person asked for less motion. */
export const scrollBehavior = (): ScrollBehavior => (lessMotion() ? "auto" : "smooth")

/** Brings the timeline on screen when a task taken from further down is to be set on it. */
export const comeIntoView = (ref: RefObject<Element | null>) =>
  requestAnimationFrame(() =>
    ref.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() }),
  )
