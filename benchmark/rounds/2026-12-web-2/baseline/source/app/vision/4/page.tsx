import type { Metadata } from "next"

import { Poster } from "./poster"

export const metadata: Metadata = {
  title: "Tide · Poster",
  description: "Vision 4 of Tide: the day planner as a Swiss typographic poster.",
}

/** Vision 4 of Tide, at `/vision/4`. */
export default function Vision() {
  return <Poster />
}
