import type { Metadata } from "next"

import { MoonDial } from "./MoonDial"

export const metadata: Metadata = {
  title: "Tide: Moon dial",
}

/** Vision 2 of Tide, at `/vision/2`: the day as a 24-hour tide clock with a moon-phase focus timer. */
export default function Vision() {
  return <MoonDial />
}
