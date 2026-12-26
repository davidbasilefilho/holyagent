import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide coming in, a vision of Tide" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tide coming in. */
export default function Page() {
  return <Vision />
}
