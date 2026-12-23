"use client"

import { type RefObject, useLayoutEffect, useRef, useSyncExternalStore } from "react"

/** Where each task that is about to move was last seen, so it can travel from there. */
const flights = new Map<string, DOMRect>()

const REDUCED = "(prefers-reduced-motion: reduce)"

const prefersReducedMotion = () => window.matchMedia(REDUCED).matches

/** Notes where a task leaves from: `from` when it was dragged, else where it is on the page. */
export const launchFrom = (id: string, from?: DOMRect) => {
  const element = document.querySelector<HTMLElement>(`[data-task="${id}"]`)
  const rect = from ?? element?.getBoundingClientRect()
  if (rect !== undefined && rect.width > 0) flights.set(id, rect)
}

/**
 * Lets a task travel from where it was launched to where it renders now, on transform alone. The
 * element must render anew or change `place` when the task moves.
 */
export const useLanding = <Element extends HTMLElement>(
  id: string,
  place: number | null,
  timing: { readonly duration: number; readonly easing: string },
): RefObject<Element | null> => {
  const ref = useRef<Element>(null)
  const { duration, easing } = timing
  useLayoutEffect(() => {
    const element = ref.current
    const from = flights.get(id)
    if (element === null || from === undefined) return
    flights.delete(id)
    if (prefersReducedMotion()) return
    const to = element.getBoundingClientRect()
    if (to.width === 0) return
    element.animate(
      [
        { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` },
        { transform: "translate(0, 0)" },
      ],
      { duration, easing },
    )
  }, [id, place, duration, easing])
  return ref
}

/** Lets an element slide to its new place among its siblings whenever `order` changes. */
export const useShift = <Element extends HTMLElement>(
  ref: RefObject<Element | null>,
  order: string,
  timing: { readonly duration: number; readonly easing: string },
) => {
  const last = useRef<{ readonly x: number; readonly y: number } | null>(null)
  const { duration, easing } = timing
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) return
    const next = { x: element.offsetLeft, y: element.offsetTop }
    const before = last.current
    last.current = next
    if (before === null || prefersReducedMotion()) return
    if (before.x === next.x && before.y === next.y) return
    element.animate(
      [
        { transform: `translate(${before.x - next.x}px, ${before.y - next.y}px)` },
        { transform: "translate(0, 0)" },
      ],
      { duration, easing },
    )
  }, [ref, order, duration, easing])
}

/** Whether a media query matches, kept up to date. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", notify)
      return () => list.removeEventListener("change", notify)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )

/** Scrolls an element, smoothly unless motion is turned down. */
export const scrollSmoothly = (element: HTMLElement | null, to: { top?: number; left?: number }) =>
  element?.scrollTo({ ...to, behavior: prefersReducedMotion() ? "auto" : "smooth" })
