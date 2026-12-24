import "@fontsource-variable/archivo/wdth.css"
import "@fontsource/courier-prime/400.css"
import "@fontsource/courier-prime/700.css"
import type { Metadata } from "next"

import { Punch } from "./punch"

export const metadata: Metadata = { title: "Punch, a vision of Tide" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card. */
export default function Vision() {
  return <Punch />
}
