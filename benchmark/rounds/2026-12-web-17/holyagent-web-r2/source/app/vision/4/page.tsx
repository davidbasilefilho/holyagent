import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Punch, a vision of Tide" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card. */
export default function Page() {
  return <Vision />
}
