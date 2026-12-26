import type { Metadata } from "next"

import { Boot } from "../../tide/parts"
import { Pebbles } from "./pebbles"

import styles from "./pebbles.module.css"

export const metadata: Metadata = { title: "Tide 5: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles, the day as a stream, the timer as a jar. */
export default function Vision() {
  return (
    <Boot className={styles.root ?? ""}>
      <Pebbles />
    </Boot>
  )
}
