import "@fontsource-variable/archivo/wdth.css"
import "@fontsource/courier-prime/latin-400.css"
import "@fontsource/courier-prime/latin-700.css"
import type { Metadata } from "next"

import { Punch } from "./punch"

export const metadata: Metadata = { title: "Tide: Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card. */
export default function Vision() {
  return <Punch />
}
