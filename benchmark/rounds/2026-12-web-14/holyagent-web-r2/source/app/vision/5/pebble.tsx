import { IconCheck } from "@tabler/icons-react"

import { CategoryIcon } from "../../tide/category-icon"
import type { CategoryId } from "../../tide/data"

import styles from "./pebbles.module.css"

/** A pebble's size says how long its task takes: more minutes, more stone. */
export const pebbleSize = (minutes: number) => {
  const height = Math.round(4.3 * minutes ** 0.62)
  return { height, width: Math.round(height * 1.24 + 10) }
}

/** No two neighbours are worn into the same shape. */
const SHAPES = [
  "58% 42% 47% 53% / 60% 52% 48% 40%",
  "44% 56% 56% 44% / 52% 60% 40% 48%",
  "52% 48% 40% 60% / 46% 56% 44% 54%",
  "47% 53% 58% 42% / 56% 46% 54% 44%",
] as const

export function Pebble({
  minutes,
  category,
  seed,
  done = false,
  scale = 1,
}: {
  readonly minutes: number
  readonly category: CategoryId
  /** Any number that stays with the task, to choose its shape. */
  readonly seed: number
  readonly done?: boolean
  readonly scale?: number
}) {
  const { width, height } = pebbleSize(minutes)
  const icon = Math.min(28, height * scale * 0.62)
  return (
    <span
      className={styles.pebble}
      data-category={category}
      aria-hidden="true"
      style={{
        width: width * scale,
        height: height * scale,
        borderRadius: SHAPES[seed % SHAPES.length],
      }}
    >
      {done ? (
        <IconCheck size={icon} stroke={3} />
      ) : icon < 7 ? null : (
        <CategoryIcon category={category} size={icon} stroke={2.1} />
      )}
    </span>
  )
}
