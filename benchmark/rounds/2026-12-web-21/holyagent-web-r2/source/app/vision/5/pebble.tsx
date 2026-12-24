import { IconCheck } from "@tabler/icons-react"
import { type CSSProperties, type Ref, type RefObject, useLayoutEffect, useRef } from "react"

import type { Category } from "../../planner/data"
import { CATEGORY_ICONS } from "../../planner/icons"
import { isMotionReduced } from "../../planner/motion"

import styles from "./pebbles.module.css"

/** A spring that goes a little past its goal and settles. */
export const SPRING = {
  duration: 620,
  easing:
    "linear(0, 0.2 6%, 0.62 16%, 0.94 26%, 1.07 36%, 1.09 42%, 1.04 54%, 0.995 68%, 0.99 76%, 1)",
}

/** Outlines worn by water: no two neighbours look alike, and one pebble keeps its own. */
const OUTLINES = [
  "54% 46% 48% 52% / 58% 52% 48% 42%",
  "46% 54% 56% 44% / 50% 58% 42% 50%",
  "58% 42% 44% 56% / 46% 54% 46% 54%",
  "50% 50% 60% 40% / 56% 44% 56% 44%",
]

const outlineOf = (seed: string) =>
  OUTLINES[[...new TextEncoder().encode(seed)].reduce((sum, code) => sum + code, 0) % 4]

/** How wide a pebble is for its minutes: longer tasks are bigger, more slowly as they grow. */
export const widthOf = (minutes: number) => Math.round(Math.min(118, 30 + Math.sqrt(minutes) * 7.6))

/** How tall a pebble is while it waits in the tray; in the stream its height is its time. */
export const heightOf = (minutes: number) => Math.round(widthOf(minutes) * 0.74)

export const kindClass = (category: Category) => styles[category]

/** A pebble: the shape of a task, with the sign of its kind on it. */
export function Pebble({
  ref,
  seed,
  category,
  width,
  height,
  done = false,
}: {
  readonly ref?: Ref<HTMLSpanElement>
  readonly seed: string
  readonly category: Category
  readonly width: number
  readonly height: number
  readonly done?: boolean
}) {
  const Icon = done ? IconCheck : CATEGORY_ICONS[category]
  return (
    <span
      ref={ref}
      className={`${styles["pebble"]} ${kindClass(category)}`}
      data-done={done || undefined}
      style={{ width, height, borderRadius: outlineOf(seed) } as CSSProperties}
      aria-hidden="true"
    >
      <Icon size={Math.min(26, Math.max(15, height * 0.5))} stroke={2.25} />
    </span>
  )
}

/** Lets what stays in a list roll to its new place when something leaves or joins it. */
export const useRoll = (ref: RefObject<HTMLElement | null>) => {
  const last = useRef<{ x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null || element.offsetWidth === 0) return
    const now = { x: element.offsetLeft, y: element.offsetTop }
    const before = last.current
    last.current = now
    if (before === null || isMotionReduced()) return
    if (before.x === now.x && before.y === now.y) return
    element.animate(
      [
        { transform: `translate(${before.x - now.x}px, ${before.y - now.y}px)` },
        { transform: "none" },
      ],
      SPRING,
    )
  })
}
