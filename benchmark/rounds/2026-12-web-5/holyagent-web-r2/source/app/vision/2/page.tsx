import type { Metadata } from "next"
import localFont from "next/font/local"

import { River } from "./river"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2",
  variable: "--font-serif",
  weight: "100 900",
  adjustFontFallback: "Times New Roman",
})
const humanist = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  variable: "--font-humanist",
  weight: "200 900",
})

export const metadata: Metadata = { title: "Tide coming in · Tide" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river, with the tide coming in. */
export default function Vision() {
  return <River fonts={`${serif.variable} ${humanist.variable}`} />
}
