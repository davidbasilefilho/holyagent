import type { Metadata } from "next"

import "@fontsource-variable/outfit/wght.css"
import { NocturneVision } from "./vision"

export const metadata: Metadata = { title: "Tide: Nocturne" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face seen at night. */
export default function Vision() {
  return <NocturneVision />
}
