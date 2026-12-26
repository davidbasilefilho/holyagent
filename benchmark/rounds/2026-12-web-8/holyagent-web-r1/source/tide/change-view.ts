import { flushSync } from "react-dom"

/** Whether the person asked for less motion. */
export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Scrolls an element to a place, smoothly unless motion is turned down. */
export const glide = (element: HTMLElement | null, to: { left?: number; top?: number }) =>
  element?.scrollTo({ ...to, behavior: prefersStill() ? "auto" : "smooth" })

/**
 * Changes what a page shows with the browser's view transition, so the old view leaves as the new
 * one arrives. Each vision styles the two halves in its `theme.css`. Where the browser has none,
 * or motion is turned down, the change is immediate.
 */
export const changeView = (update: () => void, direction: "forward" | "back" = "forward") => {
  if (typeof document.startViewTransition !== "function" || prefersStill()) {
    update()
    return
  }
  document.documentElement.dataset["direction"] = direction
  const transition = document.startViewTransition(() => flushSync(update))
  // A second change skips the first, which rejects its promises; that is fine.
  transition.ready.catch(() => undefined)
  transition.finished.catch(() => undefined)
}
