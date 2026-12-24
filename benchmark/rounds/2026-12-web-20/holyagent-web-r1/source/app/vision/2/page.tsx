import "@fontsource-variable/newsreader/opsz.css"
import "@fontsource-variable/source-sans-3/wght.css"
import type { Metadata } from "next"

import { River } from "./river"

export const metadata: Metadata = { title: "Tide Coming In, a vision of Tide" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river with its tasks afloat. */
export default function Vision() {
  return <River />
}
