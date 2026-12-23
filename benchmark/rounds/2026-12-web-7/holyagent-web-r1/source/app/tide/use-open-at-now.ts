"use client"

import { type RefObject, useLayoutEffect } from "react"

/**
 * Opens a scrolling timeline at the present moment, each time it comes into sight: `now` ends up a
 * third of the way in, down or across. Returns the move itself, for a control that repeats it.
 */
export const useOpenAtNow = (
  scroller: RefObject<HTMLElement | null>,
  now: RefObject<HTMLElement | null>,
) => {
  const show = (behavior: ScrollBehavior) => {
    const view = scroller.current
    const mark = now.current
    if (!view || !mark) return
    view.scrollTo({
      top: mark.offsetTop - view.clientHeight * 0.3,
      left: mark.offsetLeft - view.clientWidth * 0.3,
      behavior,
    })
  }
  useLayoutEffect(() => {
    const view = scroller.current
    if (!view) return
    let shown = false
    const open = () => {
      const visible = view.clientHeight > 0
      if (visible && !shown) show("instant")
      shown = visible
    }
    open()
    const observer = new ResizeObserver(open)
    observer.observe(view)
    return () => observer.disconnect()
    // oxlint-disable-next-line react/exhaustive-deps -- both refs stay the same for good
  }, [])
  return () => show(matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth")
}
