import type { Metadata } from "next"

import { Grid } from "./grid"

export const metadata: Metadata = { title: "Tide, vision 1: Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set in the Swiss manner. */
export default function Vision() {
  return <Grid />
}
