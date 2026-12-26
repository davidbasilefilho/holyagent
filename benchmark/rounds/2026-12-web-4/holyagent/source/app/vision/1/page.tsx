import type { Metadata } from "next"

import { Shoreline } from "./Shoreline"

export const metadata: Metadata = {
  title: "Tide · Shoreline",
  description: "The day as a stretch of coast: tasks are stones on the sand and focus is the tide.",
}

/** Vision 1 of Tide, Shoreline, at `/vision/1`. */
export default function Vision() {
  return <Shoreline />
}
