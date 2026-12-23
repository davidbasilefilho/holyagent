import type { Metadata } from "next"

import { GridVision } from "./grid"

export const metadata: Metadata = { title: "Grid, a vision of Tide" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set in the Swiss manner. */
export default function Vision() {
  return <GridVision />
}
