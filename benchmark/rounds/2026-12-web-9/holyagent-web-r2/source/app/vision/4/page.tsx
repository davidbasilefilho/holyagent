import type { Metadata } from "next"

import { buildDay } from "../../tide/data"
import { Punch } from "./vision"

export const metadata: Metadata = { title: "Tide, Punch" }

/** Vision 4 of Tide, at `/vision/4`. */
export default function Vision() {
  return <Punch built={buildDay()} />
}
