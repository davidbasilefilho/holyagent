import type { Metadata } from "next"

import { GridVision } from "./grid"

export const metadata: Metadata = { title: "Tide: Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a Swiss page. */
export default function Vision() {
  return <GridVision />
}
