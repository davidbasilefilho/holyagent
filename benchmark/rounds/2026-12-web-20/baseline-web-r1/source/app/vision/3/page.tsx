import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Nocturne | Tide" }

/** Vision 3 of Tide, at `/vision/3`. */
export default function Page() {
  return <Vision />
}
