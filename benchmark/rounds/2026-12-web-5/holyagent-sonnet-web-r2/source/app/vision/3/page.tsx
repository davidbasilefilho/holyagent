import type { Metadata, Viewport } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = {
  title: "Tide, Nocturne",
  description: "The day as a clock face at night: tasks are arcs on a ring, the timer is its hand.",
}

export const viewport: Viewport = { themeColor: "#11122f", colorScheme: "dark" }

/** Vision 3 of Tide, at `/vision/3`. */
export default function Page() {
  return <Vision />
}
