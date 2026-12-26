import type { Metadata } from "next"

import { Departures } from "./departures"

export const metadata: Metadata = {
  title: "Tide · Departures",
  description: "Tide as a station departures board: today's tasks leave at their times.",
}

/** Vision 2 of Tide, at `/vision/2`: the day as a station departures board. */
export default function Vision() {
  return <Departures />
}
