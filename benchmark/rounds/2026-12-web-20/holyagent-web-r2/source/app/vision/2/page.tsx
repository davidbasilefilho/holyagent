import type { Metadata } from "next"
import localFont from "next/font/local"

import { TideComingIn } from "./river"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  variable: "--font-serif",
  weight: "200 900",
  adjustFontFallback: "Times New Roman",
  preload: false,
})

const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  variable: "--font-humanist",
  weight: "200 900",
  preload: false,
})

export const metadata: Metadata = { title: "Tide Coming In" }

/** Vision 2 of Tide, at `/vision/2`. */
export default function Vision() {
  return <TideComingIn fonts={`${serif.variable} ${sans.variable}`} />
}
