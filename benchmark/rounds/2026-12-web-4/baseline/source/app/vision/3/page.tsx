import type { Metadata } from "next"

import { DialApp } from "./DialApp"

export const metadata: Metadata = {
  title: "Tide · Dial",
  description: "The whole day on one clock face, with the focus timer as its hand.",
}

/** Vision 3 of Tide, at `/vision/3`. */
export default function Vision() {
  return <DialApp />
}
