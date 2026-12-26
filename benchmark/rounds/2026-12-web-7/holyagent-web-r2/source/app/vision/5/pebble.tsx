import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import type { CategoryId } from "../../tide/data"
import { CATEGORY_ICONS } from "../../tide/parts"

import s from "./pebbles.module.css"

/** How wide a pebble is for a task of this many minutes, in the tray, the stream and the week. */
export const sizeIn = {
  tray: (minutes: number) => 22 + Math.sqrt(minutes) * 6.4,
  stream: (minutes: number) => 16 + Math.sqrt(minutes) * 5.4,
  week: (minutes: number) => Math.min(33, 11 + Math.sqrt(minutes) * 2),
}

/** One of four outlines, the same one every time for a pebble. */
const outlineOf = (id: string) =>
  id.split("").reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 4

/** A pebble: its size says how long the task takes, its fill and icon what kind it is. */
export const Pebble = ({
  id,
  category,
  size,
  done = false,
  ghost = false,
  style,
}: {
  readonly id: string
  readonly category: CategoryId
  readonly size: number
  readonly done?: boolean
  /** Only the dashed outline: a task that was planned and not finished. */
  readonly ghost?: boolean
  readonly style?: CSSProperties
}) => {
  const Icon = done ? IconCheck : CATEGORY_ICONS[category]
  return (
    <span
      className={s.pebble}
      data-category={category}
      data-outline={outlineOf(id)}
      data-done={done ? "" : undefined}
      data-ghost={ghost ? "" : undefined}
      style={{ width: size * 1.1, height: size, ...style }}
      aria-hidden="true"
    >
      <Icon size={Math.round(size * (size < 36 ? 0.56 : 0.42))} stroke={size < 36 ? 2 : 1.9} />
    </span>
  )
}
