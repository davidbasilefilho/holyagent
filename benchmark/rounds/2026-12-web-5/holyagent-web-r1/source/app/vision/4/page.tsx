import type { Metadata } from "next"

import "@fontsource-variable/archivo/wdth.css"
import "@fontsource/courier-prime/400.css"
import "@fontsource/courier-prime/700.css"
import { PunchVision } from "./vision"

export const metadata: Metadata = { title: "Tide: Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card with a command line. */
export default function Vision() {
  return <PunchVision />
}
