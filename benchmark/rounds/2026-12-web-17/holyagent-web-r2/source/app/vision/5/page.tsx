import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Pebbles and jar, a vision of Tide" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles in a stream, and a jar as the timer. */
export default function Page() {
  return <Vision />
}
