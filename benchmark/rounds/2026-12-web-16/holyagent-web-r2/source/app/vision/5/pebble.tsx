import { IconCheck } from "@tabler/icons-react"
import type { CSSProperties, ReactNode } from "react"

import { CategoryIcon } from "../../../components/category-icon"
import type { Category } from "../../../lib/example-data"

import styles from "./pebbles.module.css"

/** No two pebbles are quite alike, but one pebble always keeps its form. */
const FORMS = [
  "52% 48% 46% 54% / 58% 52% 48% 42%",
  "46% 54% 52% 48% / 50% 60% 40% 50%",
  "56% 44% 50% 50% / 46% 54% 46% 54%",
  "48% 52% 58% 42% / 56% 46% 54% 44%",
]

const formOf = (name: string) => {
  let sum = 0
  for (const letter of name) sum += letter.charCodeAt(0)
  return FORMS[sum % FORMS.length]
}

/** How wide a pebble is: its area grows with the length of its task. */
export const widthOf = (minutes: number) => Math.round(8.2 * Math.sqrt(minutes) + 2)

/** A task as a pebble: its size says how long it takes, its fill and icon what kind it is. */
export function Pebble({
  name,
  category,
  minutes,
  done = false,
  scale = 1,
  children,
}: {
  readonly name: string
  readonly category: Category
  readonly minutes: number
  readonly done?: boolean
  readonly scale?: number
  readonly children?: ReactNode
}) {
  const width = widthOf(minutes) * scale
  const icon = Math.min(28, Math.max(16, Math.round(width * 0.42)))
  return (
    <span
      aria-hidden="true"
      className={styles.pebble}
      data-category={category}
      style={{ width, height: width * 0.8, borderRadius: formOf(name) } as CSSProperties}
    >
      {!done && children}
      {done ? (
        <IconCheck size={icon} stroke={3} />
      ) : (
        <CategoryIcon category={category} size={icon} />
      )}
    </span>
  )
}

/** How wide a small stone is. */
export const stoneWidth = (minutes: number) => Math.min(34, 3.5 * Math.sqrt(minutes))

/** A pebble without a picture, for the small stacks of the week. */
export function Stone({
  name,
  category,
  minutes,
  hollow,
  scale = 1,
}: {
  readonly name: string
  readonly category: Category
  readonly minutes: number
  /** Planned but not finished, so only its outline is there. */
  readonly hollow: boolean
  readonly scale?: number
}) {
  const width = stoneWidth(minutes) * scale
  return (
    <span
      className={styles.stone}
      data-category={category}
      data-hollow={hollow || undefined}
      style={{ width, height: width * 0.78, borderRadius: formOf(name) }}
    />
  )
}
