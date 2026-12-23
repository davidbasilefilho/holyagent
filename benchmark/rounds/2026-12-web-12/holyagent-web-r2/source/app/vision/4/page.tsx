import type { Metadata } from "next"

import { BUILT_ON } from "../../tide/built-on"
import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide: Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card. */
export default function Page() {
  return <Vision builtOn={BUILT_ON} />
}
