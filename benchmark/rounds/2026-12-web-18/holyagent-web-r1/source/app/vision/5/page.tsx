import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: the day as pebbles in a stream. */
export default function Page() {
  return <Vision />
}
