import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Nocturne, a vision of Tide" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face seen at night. */
export default function Page() {
  return <Vision />
}
