import type { Metadata } from "next"
import localFont from "next/font/local"

import { TideComingIn } from "./tide-coming-in"

export const metadata: Metadata = {
  title: "Tide coming in, vision 2 of Tide",
  description: "The day as a river, with the tide coming in.",
}

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2",
  weight: "100 900",
  variable: "--font-serif",
  fallback: ["Georgia", "serif"],
})

const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
})

/** Vision 2 of Tide, at `/vision/2`. */
export default function Vision() {
  return <TideComingIn fonts={`${serif.variable} ${sans.variable}`} />
}
