import type { Metadata } from "next"

import { Console } from "./Console"

export const metadata: Metadata = {
  title: "Tide · Console",
  description: "Tide as a mission-control track editor: today's arrangement, a focus transport and last week's telemetry.",
}

/** Vision 2 of Tide, at `/vision/2`. */
export default function Vision() {
  return <Console />
}
