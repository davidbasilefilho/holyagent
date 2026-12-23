/** Movement that starts from where a thing was, for changes the layout makes in one step. */

export interface Settle {
  readonly duration: number
  readonly easing: string
}

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** The element that shows a task, and the control inside it that takes the focus. */
const taskElement = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-task="${id}"]`)].find(
    (element) => element.getClientRects().length > 0,
  )

export const taskRect = (id: string) => taskElement(id)?.getBoundingClientRect()

export const focusTask = (id: string) => {
  const element = taskElement(id)
  const main = element?.querySelector<HTMLElement>("[data-main]") ?? element
  main?.focus({ preventScroll: false })
}

const RESCUE_STEP = 40
const RESCUE_STEPS = 15

/**
 * Gives the focus to a task when the control that had it leaves the page. A menu takes a moment to
 * close, so this waits for the focus to be lost, and does nothing while something still has it.
 */
export const rescueFocus = (id: string | undefined) => {
  if (id === undefined) return
  let step = 0
  const timer = setInterval(() => {
    step += 1
    const { activeElement } = document
    const lost = activeElement === null || activeElement === document.body
    if (lost) focusTask(id)
    if (lost || step === RESCUE_STEPS) clearInterval(timer)
  }, RESCUE_STEP)
}

/** Moves a task's element from `from` to where it is now. */
export const settleTask = (id: string, from: DOMRect | undefined, { duration, easing }: Settle) => {
  const element = taskElement(id)
  if (element === undefined || from === undefined || prefersReducedMotion()) return
  const to = element.getBoundingClientRect()
  const x = from.left - to.left
  const y = from.top - to.top
  if (Math.abs(x) + Math.abs(y) < 1) return
  element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "translate(0, 0)" }], {
    duration,
    easing,
  })
}
