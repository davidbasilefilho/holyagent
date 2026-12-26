import type { Metadata } from "next"

import { Boot } from "../../tide/parts"
import { River } from "./river"

import styles from "./river.module.css"

export const metadata: Metadata = { title: "Tide 2: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tide coming in. */
export default function Vision() {
  return (
    <Boot className={styles.root ?? ""}>
      <River />
    </Boot>
  )
}
