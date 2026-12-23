import type { Metadata } from "next"

import { buildDay } from "../../tide/data"
import { PebblesAndJar } from "./vision"

export const metadata: Metadata = { title: "Tide, Pebbles and Jar" }

/** Vision 5 of Tide, at `/vision/5`. */
export default function Vision() {
  return <PebblesAndJar built={buildDay()} />
}
