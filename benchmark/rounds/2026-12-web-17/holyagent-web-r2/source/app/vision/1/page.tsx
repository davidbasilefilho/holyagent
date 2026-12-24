import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Grid, a vision of Tide" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set on a strict grid. */
export default function Page() {
  return <Vision />
}
