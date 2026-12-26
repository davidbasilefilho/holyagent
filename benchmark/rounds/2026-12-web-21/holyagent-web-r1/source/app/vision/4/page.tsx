import { InBrowser } from "../../tide/kit"
import { Punch } from "./punch"

import styles from "./punch.module.css"

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card, driven by hand or by command. */
export default function Vision() {
  return (
    <InBrowser className={styles.blank ?? ""}>
      <Punch />
    </InBrowser>
  )
}
