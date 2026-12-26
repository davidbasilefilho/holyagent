import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide, Punch" }

/** Vision 4 of Tide, at `/vision/4`. */
export default function Page() {
  return <Vision />
}
