import type { Metadata } from "next"

import { BUILT_ON } from "../../tide/built"
import { Grid } from "./grid"

export const metadata: Metadata = {
  title: "Grid, Tide vision 1",
  description: "The day as a page set in the Swiss manner: strict columns and one signal colour.",
}

/** Vision 1 of Tide, at `/vision/1`: Grid. */
export default function Vision() {
  return <Grid builtOn={BUILT_ON} />
}
