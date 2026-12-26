import type { Metadata } from "next"
import localFont from "next/font/local"

import { PebbleVision } from "./pebbles"

const round = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  variable: "--font-fredoka",
  weight: "300 700",
  fallback: ["ui-rounded", "system-ui", "sans-serif"],
})

export const metadata: Metadata = {
  title: "Tide, Pebbles and Jar",
  description: "Tasks are pebbles: they rest in the day's stream and settle in a jar of focus.",
}

/** Vision 5 of Tide, at `/vision/5`: Pebbles and Jar. */
export default function Vision() {
  return <PebbleVision fonts={round.variable} />
}
