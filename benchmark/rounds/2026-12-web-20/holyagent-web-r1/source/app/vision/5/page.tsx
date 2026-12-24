import "@fontsource-variable/fredoka/wght.css"
import type { Metadata } from "next"

import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Pebbles and Jar, a vision of Tide" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles in a stream, and a jar for the timer. */
export default function Vision() {
  return <Pebbles />
}
