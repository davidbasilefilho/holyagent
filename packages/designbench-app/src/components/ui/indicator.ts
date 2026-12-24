import { useLayoutEffect, useRef, useState } from "react"
import type { CSSProperties, RefObject } from "react"

/** The width the indicator element is drawn at before it is scaled to its target. */
export const INDICATOR_BASE = 100

/**
 * Tracks the box of the chosen item inside a group, for an indicator that slides to it. The
 * indicator moves and stretches with transform only (`translateX` and `scaleX` of a box
 * {@link INDICATOR_BASE} pixels wide), so nothing reflows while it travels; it is hidden until the
 * first measure so it never slides in from the left edge on load.
 */
export function useIndicator(
  value: string,
  selector: string,
): { readonly ref: RefObject<HTMLDivElement | null>; readonly style: CSSProperties } {
  const ref = useRef<HTMLDivElement | null>(null)
  const [box, setBox] = useState<{ readonly x: number; readonly w: number } | null>(null)
  useLayoutEffect(() => {
    const group = ref.current
    if (group === null) return undefined
    const measure = () => {
      const chosen = group.querySelector<HTMLElement>(selector)
      setBox(chosen === null ? null : { x: chosen.offsetLeft, w: chosen.offsetWidth })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(group)
    return () => observer.disconnect()
  }, [value, selector])
  return {
    ref,
    style:
      box === null
        ? { opacity: 0, width: INDICATOR_BASE }
        : {
            width: INDICATOR_BASE,
            transform: `translateX(${box.x}px) scaleX(${box.w / INDICATOR_BASE})`,
          },
  }
}
