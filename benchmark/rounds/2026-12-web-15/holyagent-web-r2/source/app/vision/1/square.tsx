import type { Category } from "../../tide/data"

import styles from "./grid.module.css"

/** The small square that marks a kind of task, always beside its name in words. */
export const Square = ({ category }: { readonly category: Category }) => (
  <span className={styles.square} data-kind={category} aria-hidden="true" />
)
