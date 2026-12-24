import { useEffect, useState } from "react"
import type { RefObject } from "react"

/** Which ends of a horizontal scroller still hide content. */
export interface ScrollCue {
  readonly start: boolean
  readonly end: boolean
}

/**
 * Tracks whether a horizontal scroller has more to show before or after what is in view, so a fade
 * can say so at that edge. It follows the scroll and every resize of the scroller, and keeps the
 * chosen item (`selector`) in view when `value` changes.
 */
export function useScrollCue(
  ref: RefObject<HTMLElement | null>,
  value: string,
  selector: string,
): ScrollCue {
  const [cue, setCue] = useState<ScrollCue>({ start: false, end: false })
  useEffect(() => {
    const scroller = ref.current
    if (scroller === null) return undefined
    const measure = () => {
      const left = scroller.scrollLeft
      const room = scroller.scrollWidth - scroller.clientWidth
      const start = left > 1
      const end = left < room - 1
      setCue((now) => (now.start === start && now.end === end ? now : { start, end }))
    }
    scroller.querySelector<HTMLElement>(selector)?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    scroller.addEventListener("scroll", measure, { passive: true })
    return () => {
      observer.disconnect()
      scroller.removeEventListener("scroll", measure)
    }
  }, [ref, value, selector])
  return cue
}
