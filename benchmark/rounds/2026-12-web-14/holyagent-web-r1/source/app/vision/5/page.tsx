import type { Metadata } from "next"

import { PebblesVision } from "./vision"

export const metadata: Metadata = { title: "Pebbles and jar | Tide" }

/** Vision 5 of Tide, at `/vision/5`. */
export default function Vision() {
  return <PebblesVision />
}
