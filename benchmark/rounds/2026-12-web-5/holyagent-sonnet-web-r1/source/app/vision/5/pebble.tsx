import { IconBook, IconBrain, IconHeart, IconHome, IconMail } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import type { CategoryId } from "../../tide/model"

import styles from "./pebbles.module.css"

const ICONS = {
  deep: IconBrain,
  admin: IconMail,
  health: IconHeart,
  home: IconHome,
  learning: IconBook,
} as const

/** How wide a pebble is: its area grows with the time the task takes. */
export const sizeOf = (minutes: number) => Math.round(14 + 8.4 * Math.sqrt(minutes))

/** No two neighbours have the same outline: a few river-worn shapes, picked by a number. */
const SHAPES = [
  "54% 46% 48% 52% / 58% 52% 48% 42%",
  "46% 54% 56% 44% / 50% 58% 42% 50%",
  "58% 42% 50% 50% / 46% 54% 46% 54%",
  "50% 50% 42% 58% / 56% 44% 56% 44%",
] as const

interface PebbleProps {
  readonly category: CategoryId
  readonly size: number
  /** Picks the outline, so a task keeps its own. */
  readonly seed: number
  readonly open?: boolean
  readonly block?: number
  readonly children?: React.ReactNode
}

/** A task as a pebble: candy fill, darker outline and the icon of its category. */
export const Pebble = ({ category, size, seed, open, block, children }: PebbleProps) => {
  const Icon = ICONS[category]
  return (
    <span
      className={styles.pebble}
      data-category={category}
      data-open={open === true || undefined}
      data-task-block={block}
      style={{ "--size": `${size}px`, borderRadius: SHAPES[seed % 4] } as CSSProperties}
      aria-hidden="true"
    >
      {children ?? <Icon size={Math.max(12, Math.round(size * 0.38))} stroke={2.2} />}
    </span>
  )
}
