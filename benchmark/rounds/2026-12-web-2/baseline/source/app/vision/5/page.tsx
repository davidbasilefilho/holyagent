import type { Metadata } from "next"

import { Shoreline } from "./shoreline"

export const metadata: Metadata = {
  title: "Tide · Shoreline",
  description: "Vision 5 of Tide: a calm, gap-based day planner, like a morning at the beach.",
}

/** Vision 5 of Tide, at `/vision/5`. */
export default function Vision() {
  return <Shoreline />
}
