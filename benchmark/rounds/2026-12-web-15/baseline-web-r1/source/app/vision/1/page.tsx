import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Grid | Tide" }

/** Vision 1 of Tide, at `/vision/1`. */
export default function Page() {
  return <Vision />
}
