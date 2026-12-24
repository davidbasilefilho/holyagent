/** How a moved task travels to its new place. */
export interface Flight {
  readonly duration: number
  readonly easing: string
}

/** Whether the person asked for less motion. */
export const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * The element that stands for a task right now: the one marked `data-task` that is on screen. A
 * vision marks each task once per visible place, on its row, its chip or its block.
 */
export const taskElement = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-task="${CSS.escape(id)}"]`)].find(
    (element) => element.getClientRects().length > 0,
  )

/** After the next render, moves a task's element from where it was to where it now is. */
export const flyFrom = (id: string, from: DOMRect | undefined, flight: Flight) => {
  if (from === undefined || prefersStill()) return
  requestAnimationFrame(() => {
    const element = taskElement(id)
    if (element === undefined) return
    const to = element.getBoundingClientRect()
    element.animate(
      [
        { translate: `${from.left - to.left}px ${from.top - to.top}px`, zIndex: 5 },
        { translate: "0px 0px", zIndex: 5 },
      ],
      flight,
    )
  })
}

/** After the next render, moves the keyboard focus to the first element a selector finds. */
export const focusSoon = (selector: string) => {
  requestAnimationFrame(() => {
    const found = [...document.querySelectorAll<HTMLElement>(selector)].find(
      (element) => element.getClientRects().length > 0,
    )
    found?.focus()
  })
}

/** After the next render, moves the keyboard focus to a task, wherever it now is. */
export const focusTaskSoon = (id: string) => {
  requestAnimationFrame(() => {
    const element = taskElement(id)
    const target =
      element?.matches("button, [tabindex]") === true ? element : element?.querySelector("button")
    target?.focus()
  })
}
