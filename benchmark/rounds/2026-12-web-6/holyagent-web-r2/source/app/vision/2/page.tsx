import type { Metadata } from "next"
import localFont from "next/font/local"

import { RiverVision } from "./river"

export const metadata: Metadata = { title: "Tide coming in, a vision of Tide" }

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-serif",
})

const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
})

/** Vision 2 of Tide, at `/vision/2`: the day as a river, with the tide coming in. */
export default function Vision() {
  return (
    <div className={`${serif.variable} ${sans.variable}`}>
      <RiverVision />
    </div>
  )
}
