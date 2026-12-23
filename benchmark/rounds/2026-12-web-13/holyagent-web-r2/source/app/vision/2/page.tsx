import type { Metadata } from "next"

import { TideProvider } from "../../tide/parts"
import { River } from "./river"

export const metadata: Metadata = { title: "Tide coming in – Tide" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river, with the tasks afloat on it. */
export default function Vision() {
  return (
    <TideProvider>
      <River />
    </TideProvider>
  )
}
