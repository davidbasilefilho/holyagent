import type { Metadata } from "next"
import localFont from "next/font/local"

import { Pebbles } from "./pebbles"

const rounded = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-rounded",
})

export const metadata: Metadata = { title: "Tide – Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles on a stream, and a jar for the timer. */
export default function Vision() {
  return <Pebbles fonts={rounded.variable} />
}
