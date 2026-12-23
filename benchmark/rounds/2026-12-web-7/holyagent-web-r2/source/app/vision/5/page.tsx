import type { Metadata } from "next"

import { fredoka } from "./fonts"
import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Tide: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles, the day as a stream, the timer as a jar. */
export default function Vision() {
  return <Pebbles font={fredoka.variable} />
}
