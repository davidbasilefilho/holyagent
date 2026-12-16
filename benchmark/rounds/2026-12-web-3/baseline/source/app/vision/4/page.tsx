import { GeistSans } from "geist/font/sans"
import type { Metadata } from "next"

import { TideWater } from "./TideWater"

export const metadata: Metadata = {
  title: "Tide: Water column",
}

/** Vision 4 of Tide, at `/vision/4`: the day as a column of water. */
export default function Vision() {
  return <TideWater fontClass={GeistSans.variable} />
}
