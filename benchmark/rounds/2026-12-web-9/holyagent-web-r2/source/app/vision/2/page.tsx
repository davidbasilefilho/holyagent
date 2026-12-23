import type { Metadata } from "next"

import { buildDay } from "../../tide/data"
import { TideComingIn } from "./vision"

export const metadata: Metadata = { title: "Tide, Tide Coming In" }

/** Vision 2 of Tide, at `/vision/2`. */
export default function Vision() {
  return <TideComingIn built={buildDay()} />
}
