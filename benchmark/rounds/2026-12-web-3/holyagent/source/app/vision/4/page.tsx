import type { Metadata } from "next"

import { Punch } from "./punch"

export const metadata: Metadata = {
  title: "Punch · Tide",
  description: "A keyboard-first punch-card planner: the day as a card of 15-minute slots.",
}

/** Vision 4 of Tide, at `/vision/4`. */
export default function Vision() {
  return <Punch />
}
