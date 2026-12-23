import type { Metadata } from "next"

import { Nocturne } from "./nocturne"

export const metadata: Metadata = { title: "Tide: Nocturne" }

/** Vision 3 of Tide, at `/vision/3`. */
export default function Vision() {
  return <Nocturne />
}
