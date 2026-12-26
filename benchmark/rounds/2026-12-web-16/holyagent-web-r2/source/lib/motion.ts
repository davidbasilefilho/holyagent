import { type RefObject, useEffect, useLayoutEffect, useRef } from "react"

import type { Planner } from "./planner"

/** How a vision moves things: how long, on which curve, and how something new appears. */
export interface MotionStyle {
  readonly duration: number
  readonly easing: string
  readonly enter: Keyframe
}

/** Whether the person asked their system for less motion. */
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** Where a dragged task was let go, by its id, so its new place can take it over from there. */
const letGo = new Map<string, DOMRect>()

export const leaveAt = (id: string, box: DOMRect) => void letGo.set(id, box)

const keyOf = (element: HTMLElement) =>
  `${element.dataset["scope"] ?? ""}:${element.dataset["flip"] ?? ""}`

/**
 * Moves every `[data-flip]` element under `root` from where it was to where it is when the tasks
 * change, and lets new ones appear. Only `translate`, `scale` and `opacity` change, so nothing is
 * laid out again while it runs.
 */
export const useFlip = (
  root: RefObject<HTMLElement | null>,
  planner: Planner,
  { duration, easing, enter }: MotionStyle,
) => {
  const before = useRef<Map<string, DOMRect> | null>(null)

  useEffect(
    () =>
      planner.onBeforeChange(() => {
        const boxes = new Map<string, DOMRect>()
        for (const element of root.current?.querySelectorAll<HTMLElement>("[data-flip]") ?? [])
          if (element.checkVisibility()) boxes.set(keyOf(element), element.getBoundingClientRect())
        before.current = boxes
      }),
    [planner, root],
  )

  useLayoutEffect(() => {
    const boxes = before.current
    if (boxes === null) return
    before.current = null
    const elements = [...(root.current?.querySelectorAll<HTMLElement>("[data-flip]") ?? [])].filter(
      (element) => element.checkVisibility(),
    )
    for (const element of elements)
      for (const animation of element.getAnimations())
        if (animation.id === "flip") animation.cancel()
    if (!calm())
      for (const element of elements) {
        const now = element.getBoundingClientRect()
        const from = letGo.get(element.dataset["flip"] ?? "") ?? boxes.get(keyOf(element))
        const move = from && { x: from.x - now.x, y: from.y - now.y }
        if (move !== undefined && Math.abs(move.x) < 1 && Math.abs(move.y) < 1) continue
        const animation = element.animate(
          move === undefined
            ? [enter, {}]
            : [{ translate: `${move.x}px ${move.y}px` }, { translate: "0px 0px" }],
          { duration, easing },
        )
        animation.id = "flip"
      }
    letGo.clear()
  })
}

/** Focuses the first of some selectors that is on the page and visible, once it has rendered. */
export const focusSoon = (...selectors: ReadonlyArray<string>) =>
  requestAnimationFrame(() => {
    for (const selector of selectors)
      for (const element of document.querySelectorAll<HTMLElement>(selector))
        if (element.checkVisibility({ visibilityProperty: true })) {
          element.focus()
          return
        }
  })
