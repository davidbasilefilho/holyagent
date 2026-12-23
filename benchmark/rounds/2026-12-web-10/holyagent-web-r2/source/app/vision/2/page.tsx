import type { Metadata } from "next"
import localFont from "next/font/local"

import { RiverVision } from "./river"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  variable: "--font-literata",
  weight: "200 900",
  fallback: ["Georgia", "serif"],
})

const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  variable: "--font-source",
  weight: "200 900",
  fallback: ["system-ui", "sans-serif"],
})

export const metadata: Metadata = {
  title: "Tide, Tide Coming In",
  description: "The day as a river: tasks float along the hours and focus fills a band with water.",
}

/** Vision 2 of Tide, at `/vision/2`: Tide Coming In. */
export default function Vision() {
  return <RiverVision fonts={`${serif.variable} ${sans.variable}`} />
}
