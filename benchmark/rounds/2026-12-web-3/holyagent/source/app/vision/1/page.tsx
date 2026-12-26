import type { Metadata } from "next"

import { Planner } from "./planner"

export const metadata: Metadata = {
  title: "Tide, vision 1: Grid",
}

/** Vision 1 of Tide, at `/vision/1`: Grid, a Swiss-style planner on a strict 12-column grid. */
export default function Vision() {
  return <Planner />
}
