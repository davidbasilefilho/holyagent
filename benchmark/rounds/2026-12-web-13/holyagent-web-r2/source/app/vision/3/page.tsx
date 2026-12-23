import type { Metadata } from "next"

import { TideProvider } from "../../tide/parts"
import { Nocturne } from "./nocturne"

export const metadata: Metadata = { title: "Nocturne – Tide" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face seen at night. */
export default function Vision() {
  return (
    <TideProvider>
      <Nocturne />
    </TideProvider>
  )
}
