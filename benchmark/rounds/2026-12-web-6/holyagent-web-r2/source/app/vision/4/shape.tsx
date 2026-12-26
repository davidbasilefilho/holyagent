import type { CategoryId } from "../../tide/data"

import styles from "./punch.module.css"

const PATHS: Readonly<Record<CategoryId, string>> = {
  deep: "M1 1H13V13H1Z",
  people: "M7 .5A6.5 6.5 0 1 1 7 13.5A6.5 6.5 0 1 1 7 .5Z",
  admin: "M7 0L14 13.5H0Z",
  body: "M7 0L14 7L7 14L0 7Z",
  home: "M5 0H9V5H14V9H9V14H5V9H0V5H5Z",
}

/** The small black shape that stands for a category: square, disc, triangle, diamond or cross. */
export function Shape({ category }: { readonly category: CategoryId }) {
  return (
    <svg className={styles["shape"]} viewBox="0 0 14 14" width={14} height={14} aria-hidden="true">
      <path d={PATHS[category]} fill="currentColor" />
    </svg>
  )
}
