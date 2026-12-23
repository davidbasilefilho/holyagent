import type { Metadata } from "next"

import { BUILT_ON } from "../../tide/built-on"
import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide: Tide Coming In" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tide coming in. */
export default function Page() {
  return <Vision builtOn={BUILT_ON} />
}
