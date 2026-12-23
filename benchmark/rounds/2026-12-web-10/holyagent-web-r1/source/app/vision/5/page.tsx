import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = { title: "Tide, Pebbles and Jar" }

/** Vision 5 of Tide, at `/vision/5`. */
export default function Page() {
  return <Vision />
}
