import type { ReactNode } from "react"

import { CATEGORY_NAMES, type CategoryId } from "../../lib/data"

import styles from "./punch.module.css"

const SHAPES: Readonly<Record<CategoryId, ReactNode>> = {
  writing: <path d="M8 1 15 15H1Z" />,
  meetings: <circle cx="8" cy="8" r="7" />,
  admin: <path d="M2 2H14V14H2Z" />,
  health: <path d="M5.5 1h5v4.500h4.500v5h-4.500v4.500h-5v-4.500h-4.500v-5h4.500Z" />,
  home: <path d="M8 0 16 8 8 16 0 8Z" />,
}

/** A category as a small black shape, with its name for a screen reader unless words stand by. */
export function Shape({
  category,
  labelled = false,
}: {
  readonly category: CategoryId
  readonly labelled?: boolean
}) {
  return (
    <>
      <svg className={styles["shape"]} viewBox="0 0 16 16" aria-hidden="true">
        {SHAPES[category]}
      </svg>
      {!labelled && <span className={styles["hidden"]}>{CATEGORY_NAMES[category]}: </span>}
    </>
  )
}
