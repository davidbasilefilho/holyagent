import { GeistPixelGrid } from "geist/font/pixel/grid"
import { GeistPixelSquare } from "geist/font/pixel/square"
import type { Metadata } from "next"

import { QuestLog } from "./quest-log"

export const metadata: Metadata = {
  title: "Tide: Quest log",
}

/** Vision 3 of Tide, at `/vision/3`: the day as a side-scrolling level. */
export default function Vision() {
  return <QuestLog className={`${GeistPixelSquare.variable} ${GeistPixelGrid.variable}`} />
}
