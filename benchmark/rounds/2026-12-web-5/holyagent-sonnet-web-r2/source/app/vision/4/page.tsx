import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = {
  title: "Tide, Punch",
  description: "The day as a punch card of quarter hours, driven by pointing or by a command line.",
}

/** Vision 4 of Tide, at `/vision/4`. */
export default function Page() {
  return <Vision />
}
