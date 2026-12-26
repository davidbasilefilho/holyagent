import type { Metadata } from "next"

import { BUILT_ON } from "../../tide/built-on"
import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide: Nocturne" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face seen at night. */
export default function Page() {
  return <Vision builtOn={BUILT_ON} />
}
