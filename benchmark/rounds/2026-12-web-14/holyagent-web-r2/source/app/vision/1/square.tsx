import type { CategoryId } from "../../tide/data"

import styles from "./grid.module.css"

/** The small square that marks a category; its name always stands beside it. */
export const Square = ({ category }: { readonly category: CategoryId }) => (
  <i className={styles.square} data-category={category} aria-hidden="true" />
)
