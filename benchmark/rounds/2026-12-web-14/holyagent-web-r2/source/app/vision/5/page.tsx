import type { Metadata } from "next"
import localFont from "next/font/local"

import { Pebbles } from "./pebbles"

export const metadata: Metadata = {
  title: "Pebbles and jar, vision 5 of Tide",
  description: "Every task a pebble, the day a stream and the timer a glass jar.",
}

const round = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-round",
})

/** Vision 5 of Tide, at `/vision/5`. */
export default function Vision() {
  return <Pebbles font={round.variable} />
}
