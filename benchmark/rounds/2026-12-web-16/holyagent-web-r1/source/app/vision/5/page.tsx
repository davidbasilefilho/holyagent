import type { Metadata } from "next"

import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Tide, vision 5: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles, the day as a stream, focus as a jar. */
export default function Vision() {
  return <Pebbles />
}
