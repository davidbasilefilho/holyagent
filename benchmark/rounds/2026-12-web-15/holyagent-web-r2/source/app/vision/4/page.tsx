import type { Metadata } from "next"

import { Punch } from "./punch"

export const metadata: Metadata = { title: "Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card with a command line. */
export default function Vision() {
  return <Punch />
}
