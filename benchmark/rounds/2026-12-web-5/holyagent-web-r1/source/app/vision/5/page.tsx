import type { Metadata } from "next"

import "@fontsource-variable/fredoka/wght.css"
import { PebbleVision } from "./vision"

export const metadata: Metadata = { title: "Tide: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles in a stream, focus as a jar that fills. */
export default function Vision() {
  return <PebbleVision />
}
