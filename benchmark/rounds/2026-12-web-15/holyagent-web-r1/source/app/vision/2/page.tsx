import "@fontsource-variable/literata/opsz.css"
import "@fontsource-variable/source-sans-3/index.css"
import type { Metadata } from "next"

import { River } from "./river"

export const metadata: Metadata = { title: "Tide: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river, with the tide coming in. */
export default function Vision() {
  return <River />
}
