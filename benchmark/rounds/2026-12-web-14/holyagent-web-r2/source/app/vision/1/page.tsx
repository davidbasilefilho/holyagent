import type { Metadata } from "next"

import { Grid } from "./grid"

export const metadata: Metadata = {
  title: "Grid, vision 1 of Tide",
  description: "The day as a page set in the Swiss manner.",
}

/** Vision 1 of Tide, at `/vision/1`. */
export default function Vision() {
  return <Grid />
}
