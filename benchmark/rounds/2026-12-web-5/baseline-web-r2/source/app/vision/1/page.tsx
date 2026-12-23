import type { Metadata } from "next"

import { BUILT_ON } from "../../tide/built-on"
import { Grid } from "./grid"

export const metadata: Metadata = { title: "Tide, Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a Swiss page. */
export default function Vision() {
  return <Grid builtOn={BUILT_ON} />
}
