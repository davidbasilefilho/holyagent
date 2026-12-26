import type { Metadata } from "next"
import localFont from "next/font/local"

import { Pebbles } from "./pebbles"

const rounded = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  variable: "--font-rounded",
  weight: "300 700",
  preload: false,
})

export const metadata: Metadata = { title: "Tide, Pebbles and Jar" }

/** Vision 5 of Tide, at `/vision/5`. */
export default function Vision() {
  return <Pebbles fonts={rounded.variable} />
}
