import type { Metadata } from "next"

import { Boot } from "../../tide/parts"
import { Punch } from "./punch"

import styles from "./punch.module.css"

export const metadata: Metadata = { title: "Tide 4: Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card. */
export default function Vision() {
  return (
    <Boot className={styles.root ?? ""}>
      <Punch />
    </Boot>
  )
}
