import {
  IconBook2,
  IconBrain,
  IconCheck,
  IconClipboardList,
  IconLeaf,
  IconUsers,
} from "@tabler/icons-react"

import type { CategoryId, Task } from "../../tide/content"
import type { Look } from "../../tide/kit"
import { fonts } from "./fonts"
import { sizeOf } from "./stream"

import styles from "./pebbles.module.css"

/** A light spring: past its place by a little, back, and still. */
export const SPRING =
  "linear(0, 0.3 9%, 0.86 22%, 1.07 32%, 1.11 38%, 1.05 50%, 0.985 63%, 0.99 74%, 1.004 86%, 1)"

const ICONS = {
  deep: IconBrain,
  people: IconUsers,
  admin: IconClipboardList,
  health: IconLeaf,
  learning: IconBook2,
} as const

export function CategoryIcon({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={2} />
}

export const LOOK: Look = {
  tokens: `${styles.tokens} ${fonts}`,
  mark: (category) => <CategoryIcon category={category} />,
}

/** Which of the few pebble shapes a task has, always the same one. */
const shapeOf = (id: string) => (Number.parseInt(id.replace(/\D/g, ""), 10) || 0) % 4

/** A task as a pebble: its size is its length, its fill and icon are its category. */
export function Stone({ task }: { readonly task: Task }) {
  const size = sizeOf(task.minutes)
  const icon = Math.round(Math.max(18, size * 0.42))
  return (
    <span
      aria-hidden="true"
      className={styles.stone}
      data-shape={shapeOf(task.id)}
      data-done={task.done || undefined}
      style={{ "--size": `${size}px` }}
    >
      {task.done ? (
        <IconCheck size={icon} stroke={2.75} />
      ) : (
        <CategoryIcon category={task.category} size={icon} />
      )}
    </span>
  )
}
