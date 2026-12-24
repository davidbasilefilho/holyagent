import type { Metadata } from "next"

import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Tide: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles on a stream, with a jar for the timer. */
export default function Vision() {
  return <Pebbles />
}
