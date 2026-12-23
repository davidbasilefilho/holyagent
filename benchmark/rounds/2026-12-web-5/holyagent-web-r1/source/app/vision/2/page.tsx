import type { Metadata } from "next"

import "@fontsource-variable/newsreader/opsz.css"
import "@fontsource-variable/source-sans-3/wght.css"
import { TideVision } from "./vision"

export const metadata: Metadata = { title: "Tide: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river the tide comes into. */
export default function Vision() {
  return <TideVision />
}
