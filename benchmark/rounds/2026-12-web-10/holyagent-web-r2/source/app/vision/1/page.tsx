import type { Metadata } from "next"

import { GridVision } from "./grid"

export const metadata: Metadata = {
  title: "Tide, Grid",
  description: "The day as a page set in the Swiss manner: an inbox, a timeline and a focus panel.",
}

/** Vision 1 of Tide, at `/vision/1`: Grid. */
export default function Vision() {
  return <GridVision />
}
