import type { Metadata } from "next"

import { Ticker } from "./ticker"

export const metadata: Metadata = {
  title: "Tide · Ticker",
  description:
    "Tide as a departure board: a keyboard-first timeline, focus timer and weekly review in monospace.",
}

/** Vision 3 of Tide, at `/vision/3`: Ticker, a brutalist departure board for the day. */
export default function Vision() {
  return <Ticker />
}
