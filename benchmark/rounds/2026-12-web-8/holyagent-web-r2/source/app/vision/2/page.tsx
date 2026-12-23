import type { Metadata } from "next"

import { BUILT_ON } from "../../tide/built"
import { literata, sourceSans } from "./fonts"
import { River } from "./river"

export const metadata: Metadata = {
  title: "Tide Coming In, Tide vision 2",
  description: "The day as a river: tasks float along the hours while the tide of focus comes in.",
}

/** Vision 2 of Tide, at `/vision/2`: Tide Coming In. */
export default function Vision() {
  return <River builtOn={BUILT_ON} fonts={`${literata.variable} ${sourceSans.variable}`} />
}
