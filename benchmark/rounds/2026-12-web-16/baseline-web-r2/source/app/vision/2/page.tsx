import type { Metadata } from "next"
import localFont from "next/font/local"

import { TideComingIn } from "./tide-coming-in"

export const metadata: Metadata = { title: "Tide: Tide coming in" }

const literata = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-literata",
  adjustFontFallback: "Times New Roman",
})

const sourceSans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-source-sans",
})

/** Vision 2 of Tide, at `/vision/2`: the day as a river, with the tide coming in. */
export default function Vision() {
  return <TideComingIn fonts={`${literata.variable} ${sourceSans.variable}`} />
}
