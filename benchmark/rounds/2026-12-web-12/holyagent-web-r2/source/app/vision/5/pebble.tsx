import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import type { CategoryId } from "../../tide/data"

import s from "./vision.module.css"

export const vars = (values: Readonly<Record<`--${string}`, string | number>>) =>
  values as CSSProperties

/** The outlines a pebble can have: no two in a row look the same. */
const SHAPES = [
  "58% 42% 46% 54% / 56% 52% 48% 44%",
  "44% 56% 58% 42% / 50% 58% 42% 50%",
  "52% 48% 40% 60% / 60% 46% 54% 40%",
  "62% 38% 52% 48% / 48% 60% 40% 52%",
  "46% 54% 48% 52% / 58% 44% 56% 42%",
] as const

const seedOf = (text: string) =>
  Array.from(text).reduce((sum, letter) => sum + letter.charCodeAt(0), 0)

/** The outline that belongs to a task, always the same one. */
export const shapeOf = (id: string) => SHAPES[seedOf(id) % SHAPES.length] ?? SHAPES[0]

/** How tall a pebble is, in pixels: it says how long its task takes. */
export const sizeOf = (minutes: number) => Math.round(34 + minutes * 0.6)

/**
 * A task as a pebble: its size is the task's length, its colour and icon the kind, and the water
 * inside it the share that was focused.
 */
export const Pebble = ({
  id,
  category,
  minutes,
  share = 0,
  done = false,
}: {
  readonly id: string
  readonly category: CategoryId
  readonly minutes: number
  readonly share?: number
  readonly done?: boolean
}) => (
  <span
    className={s.pebble}
    data-kind={category}
    style={vars({ "--size": `${sizeOf(minutes)}px`, "--shape": shapeOf(id), "--share": share })}
  >
    {share > 0 && <i aria-hidden="true" />}
    {done ? (
      <IconCheck aria-hidden="true" size={20} stroke={3} />
    ) : (
      <CategoryIcon category={category} size={20} />
    )}
  </span>
)
