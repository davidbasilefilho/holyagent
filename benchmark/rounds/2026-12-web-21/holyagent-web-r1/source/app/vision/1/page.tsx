import { InBrowser } from "../../tide/kit"
import { Grid } from "./grid"

import styles from "./grid.module.css"

/** Vision 1 of Tide, at `/vision/1`: the day as a page set on a strict grid. */
export default function Vision() {
  return (
    <InBrowser className={styles.blank ?? ""}>
      <Grid />
    </InBrowser>
  )
}
