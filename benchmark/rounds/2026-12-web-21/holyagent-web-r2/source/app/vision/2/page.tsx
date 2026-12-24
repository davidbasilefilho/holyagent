import type { Metadata } from "next"
import localFont from "next/font/local"

import { River } from "./river"

const literata = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-literata",
})

const sourceSans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-source-sans",
})

export const metadata: Metadata = { title: "Tide: Tide Coming In" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tide coming in. */
export default function Vision() {
  return (
    <div className={`${literata.variable} ${sourceSans.variable}`}>
      <River />
    </div>
  )
}
