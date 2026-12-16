import type { Metadata } from "next"

import { Nocturne } from "./nocturne"

export const metadata: Metadata = {
  title: "Tide, Nocturne",
  description: "Tide vision 3: the day as a clock face at night.",
}

/** Vision 3 of Tide, at `/vision/3`: Nocturne. */
export default function Vision() {
  return <Nocturne />
}
