import type { Metadata } from "next"

import { Grid } from "./grid"

export const metadata: Metadata = { title: "Tide: Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set on a strict grid. */
export default function Vision() {
  return <Grid />
}
