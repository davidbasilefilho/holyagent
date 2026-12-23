import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { type CategoryId, STEP } from "../../tide/data"

import styles from "./pebble.module.css"

/** The size of a pebble in pixels: its area grows with the length of its task. */
export const pebbleSize = (minutes: number) => 18 + 26 * Math.sqrt(minutes / STEP)

interface PebbleProps {
  readonly minutes: number
  readonly category: CategoryId
  readonly done?: boolean
  /** Picks one of a few outlines, so no two neighbours are the same stone. */
  readonly cut?: number
  readonly className?: string | undefined
}

/** A task as a pebble: candy filled by category, with its icon, or a check once it is done. */
export function Pebble({ minutes, category, done = false, cut = 0, className }: PebbleProps) {
  return (
    <span
      className={`${styles["pebble"]} ${className ?? ""}`}
      style={{ "--size": pebbleSize(minutes) } as CSSProperties}
      data-category={category}
      data-cut={cut % 4}
      aria-hidden="true"
    >
      {done ? (
        <IconCheck size={22} stroke={3} />
      ) : (
        <CategoryIcon category={category} size={22} stroke={2} />
      )}
    </span>
  )
}
