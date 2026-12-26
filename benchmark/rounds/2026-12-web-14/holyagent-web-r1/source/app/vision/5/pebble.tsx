import type { Ref } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import type { CategoryId } from "../../tide/model"

import s from "./vision.module.css"

/** Five river-worn outlines. A pebble keeps the one its name gives it. */
const SHAPES = [
  "52% 48% 46% 54% / 58% 54% 46% 42%",
  "46% 54% 55% 45% / 50% 60% 40% 50%",
  "57% 43% 48% 52% / 47% 52% 48% 53%",
  "49% 51% 58% 42% / 56% 46% 54% 44%",
  "55% 45% 43% 57% / 52% 57% 43% 48%",
]

export const shapeOf = (name: string) => {
  const sum = Array.from(name).reduce((total, letter) => total + (letter.codePointAt(0) ?? 0), 0)
  return SHAPES[sum % SHAPES.length] ?? "50%"
}

/**
 * A pebble's width in hours of the stream. It grows with the square root of the time, so its area
 * says how long the task takes, and is never taller than the time itself.
 */
export const pebbleSize = (minutes: number) => Math.min(minutes / 60, 0.085 * Math.sqrt(minutes))

/** One task as a pebble. Its size comes from the hour height of the page it lies on. */
export function Pebble({
  id,
  category,
  minutes,
  done = false,
  running = false,
  ref,
  ghost = false,
}: {
  readonly id: string
  readonly category: CategoryId
  readonly minutes: number
  readonly done?: boolean
  readonly running?: boolean
  readonly ref?: Ref<HTMLSpanElement>
  readonly ghost?: boolean
}) {
  return (
    <span
      ref={ref}
      className={s.pebble}
      data-category={category}
      data-task={ghost ? undefined : id}
      data-ghost={ghost ? "" : undefined}
      data-done={done ? "" : undefined}
      data-running={running ? "" : undefined}
      aria-hidden="true"
      style={{ "--k": pebbleSize(minutes).toFixed(4), borderRadius: shapeOf(id) }}
    >
      <CategoryIcon category={category} size={minutes < 30 ? 15 : minutes < 60 ? 22 : 28} />
    </span>
  )
}
