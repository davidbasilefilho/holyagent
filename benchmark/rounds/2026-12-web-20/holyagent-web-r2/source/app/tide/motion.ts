"use client"

import { type RefObject, useLayoutEffect, useRef, useSyncExternalStore } from "react"

const subscribeTo = (query: string) => (notify: () => void) => {
  const media = window.matchMedia(query)
  media.addEventListener("change", notify)
  return () => media.removeEventListener("change", notify)
}

/** Whether a media query matches, followed as it changes. */
export const useMedia = (query: string) =>
  useSyncExternalStore(
    subscribeTo(query),
    () => window.matchMedia(query).matches,
    () => false,
  )

const wantsStillness = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Where dragged tasks were let go, until the place they land in picks them up. */
const flights = new Map<string, DOMRect>()

/** Notes where a dragged task was let go, so {@link useLanding} can bring it home from there. */
export const launch = (id: string, from: DOMRect) => {
  flights.set(id, from)
  window.setTimeout(() => {
    if (flights.get(id) === from) flights.delete(id)
  }, 200)
}

export interface Landing {
  readonly duration: number
  readonly easing: string
}

/** Lets an element fly in from where its task was let go, whenever the task's place changes. */
export const useLanding = (
  id: string,
  place: number | null,
  element: RefObject<HTMLElement | null>,
  { duration, easing }: Landing,
) => {
  useLayoutEffect(() => {
    const from = flights.get(id)
    const target = element.current
    if (from === undefined || target === null) return
    const box = target.getBoundingClientRect()
    if (box.width === 0) return
    flights.delete(id)
    if (wantsStillness()) return
    target.animate(
      [
        { transform: `translate(${from.left - box.left}px, ${from.top - box.top}px)`, zIndex: 5 },
        { transform: "none", zIndex: 5 },
      ],
      { duration, easing },
    )
  }, [id, place, element, duration, easing])
}

/** Lets the children of a list glide to their new places when `key`, the order of them, changes. */
export const useShuffle = (
  list: RefObject<HTMLElement | null>,
  key: string,
  { duration, easing }: Landing,
) => {
  const places = useRef(new Map<string, DOMRect>())
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>()
    const origin = list.current?.getBoundingClientRect()
    if (!origin) return
    for (const child of list.current?.children ?? []) {
      const id = child instanceof HTMLElement ? child.dataset["task"] : undefined
      if (id === undefined) continue
      const box = child.getBoundingClientRect()
      const local = new DOMRect(box.left - origin.left, box.top - origin.top, box.width, box.height)
      next.set(id, local)
      const before = places.current.get(id)
      if (!before || before.width === 0 || local.width === 0 || wantsStillness()) continue
      const x = before.left - local.left
      const y = before.top - local.top
      if (x !== 0 || y !== 0)
        child.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], {
          duration,
          easing,
        })
    }
    places.current = next
  }, [list, key, duration, easing])
}
