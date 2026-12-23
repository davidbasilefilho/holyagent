import type { Metadata } from "next"

import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Pebbles and jar, a vision of Tide" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles in a stream, and focus as a jar of them. */
export default function Vision() {
  return <Pebbles />
}
