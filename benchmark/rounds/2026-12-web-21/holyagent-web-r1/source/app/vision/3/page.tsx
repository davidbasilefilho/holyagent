import { InBrowser } from "../../tide/kit"
import { Nocturne } from "./nocturne"

import styles from "./nocturne.module.css"

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face seen at night. */
export default function Vision() {
  return (
    <InBrowser className={styles.blank ?? ""}>
      <Nocturne />
    </InBrowser>
  )
}
