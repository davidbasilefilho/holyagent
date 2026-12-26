import type { CategoryId, Task } from "../../tide/data"
import { CATEGORY_ICONS } from "../../tide/icons"

import styles from "./vision.module.css"

/** Four worn stones, drawn in a box of 100 by 100. */
const STONES = [
  "M50 4C78 3 96 20 96 48S82 96 50 96 4 80 4 52 20 5 50 4Z",
  "M44 5C72 0 95 16 96 44S84 93 56 96 6 88 4 58 16 10 44 5Z",
  "M56 4C84 6 98 28 95 56S74 97 46 95 2 74 5 46 28 2 56 4Z",
  "M48 6C70 2 98 12 95 42S90 89 60 95 8 91 5 62 22 10 48 6Z",
] as const

/** Which of the stones a name gets, the same one every time. */
const stoneOf = (name: string) => {
  const sum = Array.from(name).reduce((all, letter) => all + (letter.codePointAt(0) ?? 0), 0)
  return STONES[sum % STONES.length] ?? STONES[0]
}

/** The width of a pebble in the tray, in pixels: the longer the task, the larger the stone. */
export const pebbleWidth = (minutes: number) => Math.min(100, Math.round(36 + minutes * 0.62))

interface PebbleProps {
  readonly name: string
  readonly category: CategoryId
  /** In pixels, or as a CSS length. */
  readonly width: number | string
  readonly height: number | string
  /** The share of the pebble the water has reached, 0 to 1. */
  readonly wet?: number
  /** Drawn as a dashed outline: a place for a pebble, not one. */
  readonly isPlace?: boolean
  readonly hasIcon?: boolean
}

/** A task as a stone in the candy tone of its category, with the category's icon on it. */
export const Pebble = ({
  name,
  category,
  width,
  height,
  wet = 0,
  isPlace = false,
  hasIcon = true,
}: PebbleProps) => {
  const Icon = CATEGORY_ICONS[category]
  const stone = stoneOf(name)
  return (
    <span
      className={styles.pebble}
      data-category={category}
      data-place={isPlace || undefined}
      style={{ width, height }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <path className={styles.stone} d={stone} />
        {wet > 0 ? (
          <path
            className={styles.wet}
            d={stone}
            style={{ clipPath: `inset(0 0 ${(1 - wet) * 100}% 0)` }}
          />
        ) : null}
        {isPlace ? null : <ellipse className={styles.shine} cx={34} cy={20} rx={15} ry={6} />}
      </svg>
      {hasIcon && !isPlace && typeof height === "number" ? (
        <Icon size={Math.min(26, Math.max(14, height * 0.42))} stroke={2} />
      ) : null}
    </span>
  )
}

/** A task's pebble as it lies in the tray or in the hand. */
export const TaskPebble = ({ task }: { readonly task: Task }) => {
  const width = pebbleWidth(task.minutes)
  return (
    <Pebble
      name={task.id}
      category={task.category}
      width={width}
      height={Math.round(width * 0.76)}
    />
  )
}
