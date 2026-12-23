/** Runs `then` after the next two frames, when a change is on screen and pop-ups have closed. */
const settled = (then: () => void) => {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(then)
  })
  return () => cancelAnimationFrame(frame)
}

/** Focuses the visible element that stands for task `id`, marked with `data-task`. */
const focusTask = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-task="${id}"]`)]
    .find((element) => element.checkVisibility({ visibilityProperty: true }))
    ?.focus()

const isLost = () => document.activeElement === null || document.activeElement === document.body

/**
 * Brings keyboard focus back when a change took away the element that had it, such as a task that
 * went from the waiting list onto the day: to `fallback` when given, else to the task itself.
 */
export const returnFocus = (id: string | null, fallback: HTMLElement | null) =>
  settled(() => {
    if (!isLost()) return
    if (fallback !== null) fallback.focus()
    else if (id !== null) focusTask(id)
  })
