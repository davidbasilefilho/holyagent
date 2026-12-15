import type { Metadata } from "next"

import { PosterApp } from "./PosterApp"

export const metadata: Metadata = {
  title: "Tide · Poster",
  description: "Tide as a Swiss poster: heavy numerals, hard rules and a full-bleed yellow focus takeover.",
}

/** Vision 4 of Tide, at `/vision/4`. */
export default function Vision() {
  return <PosterApp />
}
