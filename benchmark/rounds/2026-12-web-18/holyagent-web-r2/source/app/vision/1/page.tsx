import type { Metadata } from "next"

import { Boot } from "../../tide/parts"
import { Grid } from "./grid"

import styles from "./grid.module.css"

export const metadata: Metadata = { title: "Tide 1: Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set in the Swiss manner. */
export default function Vision() {
  return (
    <Boot className={styles.root ?? ""}>
      <Grid />
    </Boot>
  )
}
