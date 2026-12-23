import {
  IconBallBowling,
  IconBulb,
  IconCheck,
  IconMailFilled,
  IconMessageCircle,
  IconPlant2,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import type { Category } from "../../tide/data"

import styles from "./pebbles.module.css"

const ICONS = {
  deep: IconBulb,
  admin: IconMailFilled,
  people: IconMessageCircle,
  home: IconPlant2,
  health: IconBallBowling,
} as const

/** How wide a pebble is: its area, not its width, grows with the time a task takes. */
export const sizeOf = (minutes: number) => Math.round(12 + 9.2 * Math.sqrt(minutes))

/** Round but never a circle: a few river-worn outlines, picked by the pebble's name. */
const OUTLINES = [
  "58% 42% 52% 48% / 52% 58% 42% 48%",
  "46% 54% 44% 56% / 56% 46% 54% 44%",
  "54% 46% 58% 42% / 46% 54% 46% 54%",
  "44% 56% 50% 50% / 52% 44% 56% 48%",
]
const outlineOf = (name: string) =>
  OUTLINES[Array.from(name).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 4]

/** One pebble, in the candy colour and with the icon of its category. */
export function Stone({
  category,
  size,
  name,
  done = false,
}: {
  readonly category: Category
  readonly size: number
  readonly name: string
  readonly done?: boolean
}) {
  const Icon = done ? IconCheck : ICONS[category]
  return (
    <span
      className={styles["stone"]}
      data-category={category}
      data-done={done || undefined}
      style={{ "--size": `${size}px`, borderRadius: outlineOf(name) } as CSSProperties}
      aria-hidden="true"
    >
      {size >= 24 ? <Icon size={Math.min(30, size * 0.46)} stroke={2.25} /> : null}
    </span>
  )
}
