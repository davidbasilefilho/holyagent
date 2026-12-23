import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = {
  title: "Tide, Tide Coming In",
  description:
    "The day as a river: tasks afloat along the hours, and a timer that fills with water.",
}

/** Vision 2 of Tide, at `/vision/2`. */
export default function Page() {
  return <Vision />
}
