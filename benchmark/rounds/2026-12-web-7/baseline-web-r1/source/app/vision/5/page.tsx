import type { Metadata } from "next"

import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Tide, Pebbles and Jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks are pebbles, the day is a stream, the timer is a jar. */
export default function Vision() {
  return <Pebbles />
}
