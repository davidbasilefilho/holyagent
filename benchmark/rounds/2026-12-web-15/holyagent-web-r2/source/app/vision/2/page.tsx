import type { Metadata } from "next"

import { River } from "./river"

export const metadata: Metadata = { title: "Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river, with tasks afloat on it. */
export default function Vision() {
  return <River />
}
