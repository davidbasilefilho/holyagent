import { InBrowser } from "../../tide/kit"
import { Shore } from "./shore"

import styles from "./shore.module.css"

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tide coming in. */
export default function Vision() {
  return (
    <InBrowser className={styles.blank ?? ""}>
      <Shore />
    </InBrowser>
  )
}
