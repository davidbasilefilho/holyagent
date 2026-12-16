import { DAY_START } from "../../tide/data"
import { PPM } from "./geometry"

/** Scrolls the band just far enough that a slot, and a little room around it, is in view. */
export function revealSlot(
  scroller: HTMLElement | null,
  start: number,
  minutes: number,
  smooth: boolean,
): void {
  if (!scroller) return
  const left = (start - DAY_START) * PPM
  const right = left + minutes * PPM
  const margin = 56
  let to: number | null = null
  if (left - margin < scroller.scrollLeft) to = left - margin
  else if (right + margin > scroller.scrollLeft + scroller.clientWidth) {
    to = right + margin - scroller.clientWidth
  }
  if (to !== null)
    scroller.scrollTo({ left: Math.max(0, to), behavior: smooth ? "smooth" : "auto" })
}
