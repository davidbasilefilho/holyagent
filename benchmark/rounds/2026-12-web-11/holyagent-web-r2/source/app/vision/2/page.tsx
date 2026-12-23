import type { Metadata } from "next"
import localFont from "next/font/local"

import { River } from "./river"

export const metadata: Metadata = { title: "Tide: Tide coming in" }

const literata = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-standard-normal.woff2",
  weight: "200 900",
  variable: "--font-literata",
})

const cabin = localFont({
  src: "../../../node_modules/@fontsource-variable/cabin/files/cabin-latin-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-cabin",
})

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tide coming in. */
export default function Vision() {
  return <River fonts={`${literata.variable} ${cabin.variable}`} />
}
