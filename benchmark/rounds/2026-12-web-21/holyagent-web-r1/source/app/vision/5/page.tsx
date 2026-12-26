import { InBrowser } from "../../tide/kit"
import { Pebbles } from "./pebbles"

import styles from "./pebbles.module.css"

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles in a stream, and a jar that fills with water. */
export default function Vision() {
  return (
    <InBrowser className={styles.blank ?? ""}>
      <Pebbles />
    </InBrowser>
  )
}
