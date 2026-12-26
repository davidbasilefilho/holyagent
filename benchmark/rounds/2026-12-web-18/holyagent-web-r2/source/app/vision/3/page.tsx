import type { Metadata } from "next"

import { Boot } from "../../tide/parts"
import { Nocturne } from "./nocturne"

import styles from "./nocturne.module.css"

export const metadata: Metadata = { title: "Tide 3: Nocturne" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face seen at night. */
export default function Vision() {
  return (
    <Boot className={styles.root ?? ""}>
      <Nocturne />
    </Boot>
  )
}
