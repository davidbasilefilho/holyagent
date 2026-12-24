import type { Metadata } from "next"
import localFont from "next/font/local"

import { River } from "./river"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2",
  weight: "200 800",
  variable: "--font-serif",
})

const humanist = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
})

export const metadata: Metadata = { title: "Tide – Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river that fills as its plan is focused. */
export default function Vision() {
  return <River fonts={`${serif.variable} ${humanist.variable}`} />
}
