import { flushSync } from "react-dom"

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** How a dropped task travels from the hand to its place. */
export interface Settle {
  readonly duration: number
  readonly easing: string
}

/** The element of a task that is on screen now, of the ones carrying `attribute`. */
export const visibleElement = (attribute: string, id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[${attribute}="${CSS.escape(id)}"]`)].find(
    (element) => element.checkVisibility(),
  )

/** Moves a task's element from where it was let go to where it now rests. */
export const settleInto = (id: string, from: DOMRect, { duration, easing }: Settle) => {
  const element = visibleElement("data-item", id)
  if (element === undefined || reducedMotion()) return
  const to = element.getBoundingClientRect()
  element.animate(
    [
      { translate: `${from.left - to.left}px ${from.top - to.top}px`, zIndex: 5 },
      { translate: "0px 0px", zIndex: 5 },
    ],
    { duration, easing },
  )
}

const ignore = () => undefined

/** Changes the view, cross-fading or sliding as the vision's styles say. */
export const changeView = (update: () => void) => {
  if (reducedMotion() || document.startViewTransition === undefined) {
    update()
    return
  }
  const transition = document.startViewTransition(() => flushSync(update))
  transition.ready.catch(ignore)
  transition.finished.catch(ignore)
  transition.updateCallbackDone.catch(ignore)
}
