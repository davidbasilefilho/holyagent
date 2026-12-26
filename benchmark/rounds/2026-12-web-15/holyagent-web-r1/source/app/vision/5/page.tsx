import "@fontsource-variable/fredoka/wdth.css"
import type { Metadata } from "next"

import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Tide: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks are pebbles in a stream, and focus fills a jar. */
export default function Vision() {
  return <Pebbles />
}
