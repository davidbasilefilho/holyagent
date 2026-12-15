import type { Metadata } from "next"

import { Signal } from "./signal"

export const metadata: Metadata = {
  title: "Tide · Signal",
  description: "Tide as an instrument console: a tape timeline, a pixel focus readout and weekly telemetry.",
}

/** Vision 2 of Tide, at `/vision/2`: Signal, the instrument console. */
export default function Vision() {
  return <Signal />
}
