import {
  type Icon,
  IconBulb,
  IconCheck,
  IconHeart,
  IconHomeHeart,
  IconMoodSmile,
  IconPaperclip,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import type { Category } from "../../tide/data"

import styles from "./pebbles.module.css"

const ICONS: Readonly<Record<Category, Icon>> = {
  deep: IconBulb,
  admin: IconPaperclip,
  people: IconMoodSmile,
  home: IconHomeHeart,
  health: IconHeart,
}

/** How wide a pebble is in pixels: its area grows with the length of the task. */
export const sizeOf = (minutes: number) => Math.round(9.7 * Math.sqrt(minutes))

/** Four hand-worn outlines, so no two neighbours look stamped. */
const SHAPES = [
  "56% 44% 52% 48% / 50% 58% 42% 50%",
  "46% 54% 44% 56% / 58% 46% 54% 42%",
  "52% 48% 60% 40% / 44% 54% 46% 56%",
  "60% 40% 48% 52% / 52% 48% 52% 48%",
]

export const shapeOf = (seed: string) =>
  SHAPES[(seed.length + seed.charCodeAt(0) + seed.charCodeAt(seed.length - 1)) % SHAPES.length]

/** The bare mark of a kind of task: a small pebble with its icon. */
export const Mark = ({ category }: { readonly category: Category }) => {
  const Glyph = ICONS[category]
  return (
    <span className={styles.mark} data-kind={category}>
      <Glyph size={16} stroke={2.25} aria-hidden="true" />
    </span>
  )
}

/** A task as a pebble: its size is its length, its colour and icon are its kind. */
export const Pebble = ({
  id,
  category,
  minutes,
  done = false,
}: {
  readonly id: string
  readonly category: Category
  readonly minutes: number
  readonly done?: boolean
}) => {
  const Glyph = ICONS[category]
  const size = sizeOf(minutes)
  return (
    <span
      className={styles.pebble}
      data-kind={category}
      style={{ "--d": `${size}px`, borderRadius: shapeOf(id) } as CSSProperties}
      aria-hidden="true"
    >
      <Glyph size={Math.min(36, Math.max(20, size * 0.42))} stroke={2} />
      {done && (
        <span className={styles.badge}>
          <IconCheck size={14} stroke={3.5} />
        </span>
      )}
    </span>
  )
}
