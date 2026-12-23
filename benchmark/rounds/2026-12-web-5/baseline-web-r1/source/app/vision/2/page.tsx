import type { Metadata } from "next"

import { River } from "./river"

export const metadata: Metadata = { title: "Tide: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`. */
export default function Vision() {
  return <River />
}
