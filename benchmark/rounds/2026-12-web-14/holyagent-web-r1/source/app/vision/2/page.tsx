import type { Metadata } from "next"

import { RiverVision } from "./vision"

export const metadata: Metadata = { title: "Tide coming in | Tide" }

/** Vision 2 of Tide, at `/vision/2`. */
export default function Vision() {
  return <RiverVision />
}
