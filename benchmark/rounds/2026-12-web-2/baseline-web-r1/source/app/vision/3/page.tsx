import type { Metadata } from "next"

import { Orbit } from "./orbit"

export const metadata: Metadata = {
  title: "Tide · Orbit",
  description: "Vision 3 of Tide: the day as one revolution of a 24-hour dial.",
}

/** Vision 3 of Tide, at `/vision/3`. */
export default function Vision() {
  return <Orbit />
}
