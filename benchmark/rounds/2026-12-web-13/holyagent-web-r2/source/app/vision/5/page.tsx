import type { Metadata } from "next"

import { TideProvider } from "../../tide/parts"
import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Pebbles and jar – Tide" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles in a stream, and a jar for a timer. */
export default function Vision() {
  return (
    <TideProvider>
      <Pebbles />
    </TideProvider>
  )
}
