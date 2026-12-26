import type { Metadata } from "next"

import { buildDay } from "../../tide/data"
import { Nocturne } from "./vision"

export const metadata: Metadata = { title: "Tide, Nocturne" }

/** Vision 3 of Tide, at `/vision/3`. */
export default function Vision() {
  return <Nocturne built={buildDay()} />
}
