import type { Metadata } from "next"
import localFont from "next/font/local"

import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Tide: Pebbles and jar" }

const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-fredoka",
})

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles in a stream, and a jar as the timer. */
export default function Vision() {
  return <Pebbles fonts={fredoka.variable} />
}
