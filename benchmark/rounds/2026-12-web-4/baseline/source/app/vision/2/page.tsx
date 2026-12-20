import type { Metadata } from "next"

import { Departures } from "./Departures"

export const metadata: Metadata = {
  title: "Tide · Departures",
  description: "Your day as a station departures board: services, boarding and the operator’s log.",
}

/** Vision 2 of Tide, at `/vision/2`. */
export default function Vision() {
  return <Departures />
}
