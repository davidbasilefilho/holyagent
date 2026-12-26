import "@fontsource-variable/fredoka/standard.css"
import type { Metadata } from "next"

import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Pebbles and jar · Tide" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles, a stream for the day and a jar for focus. */
export default function Vision() {
  return <Pebbles />
}
