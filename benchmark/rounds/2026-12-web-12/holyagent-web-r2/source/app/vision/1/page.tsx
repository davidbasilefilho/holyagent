import type { Metadata } from "next"

import { BUILT_ON } from "../../tide/built-on"
import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide: Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set in the Swiss manner. */
export default function Page() {
  return <Vision builtOn={BUILT_ON} />
}
