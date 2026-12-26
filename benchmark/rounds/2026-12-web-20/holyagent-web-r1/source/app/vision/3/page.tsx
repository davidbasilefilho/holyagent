import "@fontsource-variable/outfit/wght.css"
import type { Metadata } from "next"

import { Nocturne } from "./nocturne"

export const metadata: Metadata = { title: "Nocturne, a vision of Tide" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face at night. */
export default function Vision() {
  return <Nocturne />
}
