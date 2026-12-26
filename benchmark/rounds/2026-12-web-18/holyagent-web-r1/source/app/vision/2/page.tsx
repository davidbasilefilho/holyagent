import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river the tide fills. */
export default function Page() {
  return <Vision />
}
