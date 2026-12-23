import type { Metadata } from "next"

import { BUILT_ON } from "../../tide/built-on"
import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide: Pebbles and Jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles, the day as a stream, the timer as a jar. */
export default function Page() {
  return <Vision builtOn={BUILT_ON} />
}
