import type { Metadata } from "next"
import localFont from "next/font/local"

import { Pebbles } from "./pebbles"

const round = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  variable: "--font-round",
  weight: "300 700",
})

export const metadata: Metadata = { title: "Pebbles and jar · Tide" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles, the day a stream, the timer a glass jar. */
export default function Vision() {
  return <Pebbles fonts={round.variable} />
}
