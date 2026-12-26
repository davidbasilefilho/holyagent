import { type RefObject, useLayoutEffect, useRef } from "react"

/** How a vision moves things that change place. */
export interface Feel {
  readonly duration: number
  readonly easing: string
}

export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Where a task was on screen just before it changed place, by task id. */
const origins = new Map<string, DOMRect>()

const visible = (element: Element) => {
  const box = element.getBoundingClientRect()
  return box.width > 0 && box.height > 0
}

/** The task's element that is on screen now, if there is one. */
export const taskElement = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-task="${id}"]`)].find(visible)

export const rememberOrigin = (id: string, box = taskElement(id)?.getBoundingClientRect()) => {
  if (box !== undefined) origins.set(id, box)
}

/** Drops a remembered place when the task did not move after all. */
export const forgetOrigin = (id: string) => {
  origins.delete(id)
}

/** Farther than this, a task fades in near its place instead of crossing the page. */
const FAR = 260
const NEAR = 48

/** Moves an element from where its task was to where it is now, whenever `place` changes. */
export const useArrival = (
  ref: RefObject<HTMLElement | null>,
  id: string,
  place: string | number | null,
  feel: Feel,
) => {
  const { duration, easing } = feel
  useLayoutEffect(() => {
    const from = origins.get(id)
    const element = ref.current
    if (from === undefined || element === null || !visible(element)) return
    origins.delete(id)
    if (prefersStill()) return
    const to = element.getBoundingClientRect()
    const x = from.left - to.left
    const y = from.top - to.top
    const distance = Math.hypot(x, y)
    if (distance < 1) return
    const scale = distance > FAR ? NEAR / distance : 1
    element.animate(
      [
        { translate: `${x * scale}px ${y * scale}px`, ...(distance > FAR ? { opacity: 0 } : {}) },
        { translate: "0 0" },
      ],
      { duration, easing },
    )
  }, [ref, id, place, duration, easing])
}

/** Slides the items of a list (`data-flip`) to their new places when the list changes. */
export const useListFlip = (ref: RefObject<HTMLElement | null>, keys: string, feel: Feel) => {
  const { duration, easing } = feel
  const last = useRef<{ width: number; at: Map<string, { x: number; y: number }> } | null>(null)
  useLayoutEffect(() => {
    const list = ref.current
    if (list === null) return
    const at = new Map<string, { x: number; y: number }>()
    const width = list.offsetWidth
    const previous = last.current
    for (const item of list.querySelectorAll<HTMLElement>("[data-flip]")) {
      const key = item.dataset["flip"] ?? ""
      const place = { x: item.offsetLeft, y: item.offsetTop }
      at.set(key, place)
      const before = previous?.at.get(key)
      if (before === undefined || previous?.width !== width || prefersStill()) continue
      const x = before.x - place.x
      const y = before.y - place.y
      if (x === 0 && y === 0) continue
      item.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], { duration, easing })
    }
    last.current = { width, at }
  }, [ref, keys, duration, easing])
}

/**
 * Scrolls a timeline until a stretch of it shows, with some room around it. The stretch is given
 * as shares of the whole track, 0 to 1.
 */
export const reveal = (
  scroller: HTMLElement | null,
  from: number,
  to: number,
  axis: "x" | "y" = "y",
) => {
  if (scroller === null) return
  const sideways = axis === "x"
  const room = 72
  const length = sideways ? scroller.scrollWidth : scroller.scrollHeight
  const size = sideways ? scroller.clientWidth : scroller.clientHeight
  const position = sideways ? scroller.scrollLeft : scroller.scrollTop
  const first = from * length - room
  const last = to * length + room
  const target = first < position ? first : last > position + size ? last - size : position
  if (target === position) return
  scroller.scrollTo({
    [sideways ? "left" : "top"]: target,
    behavior: prefersStill() ? "instant" : "smooth",
  })
}

/** Scrolls a timeline so that a share of the track sits a third of the way into view. */
export const jumpTo = (
  scroller: HTMLElement | null,
  at: number,
  behavior: ScrollBehavior,
  axis: "x" | "y" = "y",
) => {
  if (scroller === null) return
  const sideways = axis === "x"
  const length = sideways ? scroller.scrollWidth : scroller.scrollHeight
  const size = sideways ? scroller.clientWidth : scroller.clientHeight
  scroller.scrollTo({
    [sideways ? "left" : "top"]: at * length - size / 3,
    behavior: prefersStill() ? "instant" : behavior,
  })
}

const focusable = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-task-button="${id}"]`)].find(visible)

/** Moves the keyboard to a task once the page has drawn its new state. */
export const focusTask = (id: string | undefined) => {
  if (id === undefined) return
  requestAnimationFrame(() => requestAnimationFrame(() => focusable(id)?.focus()))
}

/** The task whose button comes after (or else before) this one's on the page. */
export const neighbourOf = (id: string) => {
  const ids = [...document.querySelectorAll<HTMLElement>("[data-task-button]")]
    .filter(visible)
    .map((element) => element.dataset["taskButton"] ?? "")
  const index = ids.indexOf(id)
  return (
    ids.slice(index + 1).find((other) => other !== id) ?? ids.slice(0, Math.max(0, index)).at(-1)
  )
}
