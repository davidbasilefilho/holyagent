import type { Metadata } from "next"

import { TideComingIn } from "./tide-coming-in"

export const metadata: Metadata = { title: "Tide: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river the tide is coming into. */
export default function Vision() {
  return <TideComingIn />
}
