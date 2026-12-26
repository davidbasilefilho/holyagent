import type { Metadata } from "next"

import { literata, sourceSans } from "./fonts"
import { River } from "./river"

export const metadata: Metadata = { title: "Tide: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tide coming in. */
export default function Vision() {
  return <River fonts={`${literata.variable} ${sourceSans.variable}`} />
}
