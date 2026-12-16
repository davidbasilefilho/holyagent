import { GeistSerif } from "geist/font/serif"
import type { Metadata } from "next"

import { GraphPaper } from "./GraphPaper"

export const metadata: Metadata = {
  title: "Tide: Graph paper",
}

/** Vision 1 of Tide, at `/vision/1`: the day as a page of an engineer's graph-paper pad. */
export default function Vision() {
  return <GraphPaper fontClassName={GeistSerif.variable} />
}
