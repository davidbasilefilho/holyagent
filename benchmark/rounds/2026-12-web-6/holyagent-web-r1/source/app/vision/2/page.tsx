import type { Metadata } from "next"

import { River } from "./river"

export const metadata: Metadata = { title: "Tide coming in, a vision of Tide" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river that the tide comes into. */
export default function Vision() {
  return <River />
}
