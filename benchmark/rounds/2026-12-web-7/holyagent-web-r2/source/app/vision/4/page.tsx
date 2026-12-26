import type { Metadata } from "next"

import { archivo, courier } from "./fonts"
import { Punch } from "./punch"

export const metadata: Metadata = { title: "Tide: Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card, driven by hand or by command. */
export default function Vision() {
  return <Punch fonts={`${archivo.variable} ${courier.variable}`} />
}
