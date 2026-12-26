import type { Metadata } from "next"

import { GridVision } from "./vision"

export const metadata: Metadata = { title: "Tide: Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set in the Swiss manner. */
export default function Vision() {
  return <GridVision />
}
