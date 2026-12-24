import { type RefObject, useLayoutEffect } from "react"

export const isMotionReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** The visible element of a task, wherever it currently sits. */
export const elementOf = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-task="${CSS.escape(id)}"]`)].find(
    (element) => element.offsetWidth > 0,
  )

/** Where each task that is about to change place was last seen. */
const leftFrom = new Map<string, DOMRect>()

export const rememberPlace = (id: string, rect = elementOf(id)?.getBoundingClientRect()) => {
  if (rect !== undefined) leftFrom.set(id, rect)
}

/** Lets a task glide from where it was dropped or taken to the place it now has. */
export const useSettle = (
  ref: RefObject<HTMLElement | null>,
  id: string,
  place: number | null,
  timing: KeyframeAnimationOptions,
) => {
  useLayoutEffect(() => {
    const from = leftFrom.get(id)
    const element = ref.current
    if (from === undefined || element === null || element.offsetWidth === 0) return
    leftFrom.delete(id)
    if (isMotionReduced()) return
    const to = element.getBoundingClientRect()
    const x = from.left - to.left
    const y = from.top - to.top
    element.animate(
      [
        { translate: `${x}px ${y}px`, zIndex: 5 },
        { translate: "0px 0px", zIndex: 5 },
      ],
      timing,
    )
    // The glide belongs to a change of place alone, so the timing is not watched.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [id, place])
}

/** Moves the keyboard to the first of these that is visible, once the screen shows the change. */
export const focusOn = (...selectors: ReadonlyArray<string>) => {
  requestAnimationFrame(() => {
    const target = selectors
      .flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)])
      .find((element) => element.offsetWidth > 0)
    // A slot being placed scrolls itself into view, clear of what lies over the timeline.
    target?.focus({ preventScroll: target.matches("[data-placing]") })
  })
}
