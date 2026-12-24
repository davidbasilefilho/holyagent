import { flushSync } from "react-dom"

export interface Motion {
  /** Milliseconds. */
  readonly duration: number
  readonly easing: string
}

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

const boxes = () => {
  const found = new Map<string, DOMRect>()
  for (const element of document.querySelectorAll<HTMLElement>("[data-move]")) {
    const id = element.dataset["move"]
    const box = element.getBoundingClientRect()
    if (id !== undefined && box.width > 0) found.set(id, box)
  }
  return found
}

/**
 * Makes a change and lets every element marked `data-move="<id>"` travel from where it was to where
 * it now is. `from` says where a dragged item was let go.
 */
export const moveWith = (
  change: () => void,
  motion: Motion,
  from?: { readonly id: string; readonly box: DOMRect },
) => {
  const before = boxes()
  if (from !== undefined) before.set(from.id, from.box)
  flushSync(change)
  if (prefersReducedMotion()) return
  for (const element of document.querySelectorAll<HTMLElement>("[data-move]")) {
    const old = before.get(element.dataset["move"] ?? "")
    if (old === undefined) continue
    const box = element.getBoundingClientRect()
    if (box.width === 0) continue
    // Centers, because an item often changes its size on the way.
    const x = old.x + old.width / 2 - box.x - box.width / 2
    const y = old.y + old.height / 2 - box.y - box.height / 2
    if (Math.abs(x) + Math.abs(y) < 2) continue
    element.animate(
      [
        { translate: `${x}px ${y}px`, zIndex: 5 },
        { translate: "0 0", zIndex: 5 },
      ],
      motion,
    )
  }
}

/** Swaps one view for another as a transition where the browser has one, and at once elsewhere. */
export const swapView = (change: () => void) => {
  if (prefersReducedMotion() || !("startViewTransition" in document) || document.hidden) {
    change()
    return
  }
  const transition = document.startViewTransition(() => flushSync(change))
  // A second swap interrupts the first, which then rejects; the view itself has changed either way.
  const interrupted = () => undefined
  transition.ready.catch(interrupted)
  transition.finished.catch(interrupted)
}

/** The first element a selector finds that is on screen: a narrow layout hides whole views. */
export const visible = (selector: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(selector)).find((element) =>
    element.checkVisibility(),
  )

/**
 * Moves the keyboard focus once the current change is on the page: to what was asked for, or to
 * the timer or the current view's own button where a narrow layout hides that.
 */
export const focusSoon = (selector: string) =>
  requestAnimationFrame(() =>
    (visible(selector) ?? visible("[data-start]") ?? visible('nav [aria-pressed="true"]'))?.focus({
      preventScroll: true,
    }),
  )

export const revealSoon = (selector: string) =>
  requestAnimationFrame(() => {
    for (const element of document.querySelectorAll(selector))
      if (element.checkVisibility())
        element.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        })
  })
