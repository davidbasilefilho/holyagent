import type { Metadata } from "next"

import { TideProvider } from "../../tide/parts"
import { Punch } from "./punch"

export const metadata: Metadata = { title: "Punch – Tide" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card, driven by hand or by command. */
export default function Vision() {
  return (
    <TideProvider>
      <Punch />
    </TideProvider>
  )
}
