import type { Metadata } from "next"

import { PunchVision } from "./vision"

export const metadata: Metadata = { title: "Punch | Tide" }

/** Vision 4 of Tide, at `/vision/4`. */
export default function Vision() {
  return <PunchVision />
}
