import type { Metadata } from "next"

import { Current } from "./current"

export const metadata: Metadata = {
  title: "Tide, current",
}

/** Vision 2 of Tide, at `/vision/2`: the day as a horizontal tide. */
export default function Vision() {
  return <Current />
}
