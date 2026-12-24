import type { Metadata } from "next"

import { River } from "./river"

export const metadata: Metadata = { title: "Tide, vision 2: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river, with its tasks afloat on the water. */
export default function Vision() {
  return <River />
}
