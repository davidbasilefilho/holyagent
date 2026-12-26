import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import type { CategoryId } from "../../tide/data"
import { CategoryIcon } from "../../tide/icons"

import styles from "./pebbles.module.css"

/** Pixels of the stream for one minute: the shortest pebble then still holds its icon. */
export const FLOW = 1.6

const OUTLINES = [
  "58% 42% 47% 53% / 56% 50% 50% 44%",
  "45% 55% 56% 44% / 50% 58% 42% 50%",
  "52% 48% 40% 60% / 60% 46% 54% 40%",
  "48% 52% 60% 40% / 46% 54% 46% 54%",
] as const

/** A pebble's size says how long its task takes; it never reaches past the task's own time. */
export const pebbleSize = (minutes: number) => {
  const height = Math.min(minutes * FLOW - 2, 20 + 6.2 * Math.sqrt(Math.max(1, minutes - 14)))
  return { width: Math.round(Math.min(112, height * 1.2 + 9)), height: Math.round(height) }
}

/** A steady number from an id, so a pebble keeps its shape wherever it goes. */
const shapeOf = (id: string) =>
  OUTLINES[id.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % OUTLINES.length]

export function Pebble({
  id,
  category,
  minutes,
  done = false,
  scale = 1,
}: {
  readonly id: string
  readonly category: CategoryId
  readonly minutes: number
  readonly done?: boolean
  readonly scale?: number
}) {
  const { width, height } = pebbleSize(minutes)
  const icon = Math.round(Math.min(26, Math.max(13, height * scale * 0.5)))
  return (
    <i
      className={styles.pebble}
      data-category={category}
      data-done={done ? "" : undefined}
      style={
        {
          width: width * scale,
          height: height * scale,
          borderRadius: shapeOf(id),
        } as CSSProperties
      }
      aria-hidden="true"
    >
      {done ? (
        <IconCheck size={icon} stroke={3} />
      ) : (
        <CategoryIcon category={category} size={icon} stroke={2} />
      )}
    </i>
  )
}
