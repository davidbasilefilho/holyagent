import type { Metadata } from "next"

import { Punch } from "./punch"

export const metadata: Metadata = { title: "Tide, vision 4: Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card of quarter hours. */
export default function Vision() {
  return <Punch />
}
