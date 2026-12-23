import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { CategoryIcon } from "../../../tide/category-icon"
import type { CategoryId } from "../../../tide/data"

import styles from "./pebbles.module.css"

/** Four outlines worn by the water. A task keeps the one it was given wherever it lies. */
const WORN = [
  "58% 42% 47% 53% / 55% 60% 40% 45%",
  "44% 56% 58% 42% / 58% 46% 54% 42%",
  "52% 48% 40% 60% / 46% 58% 42% 54%",
  "47% 53% 55% 45% / 60% 44% 56% 40%",
] as const

const wornBy = (id: string) =>
  WORN[Array.from(id).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % WORN.length]

/** How large a pebble is for its minutes, so that a longer task is plainly the bigger stone. */
export const pebbleSize = (minutes: number) => {
  const height = Math.min(150, Math.round(11 + minutes * 0.97))
  return { width: Math.min(140, Math.round(height * 0.78 + 23)), height }
}

/** One task as a stone: its colour and icon say what kind it is and its size how long it takes. */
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
  const icon = Math.round(Math.min(26, 10 + height * 0.2) * Math.max(scale, 0.8))
  return (
    <span
      className={styles.pebble}
      data-category={category}
      data-done={done ? "" : undefined}
      style={
        {
          width: Math.round(width * scale),
          height: Math.round(height * scale),
          borderRadius: wornBy(id),
        } as CSSProperties
      }
      aria-hidden="true"
    >
      {done ? (
        <IconCheck size={icon} stroke={3} />
      ) : (
        <CategoryIcon category={category} size={icon} stroke={2} />
      )}
    </span>
  )
}
