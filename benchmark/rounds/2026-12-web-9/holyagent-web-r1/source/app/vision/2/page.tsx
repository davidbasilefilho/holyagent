import type { Metadata } from "next"
import localFont from "next/font/local"

import { BUILT_ON } from "../../tide/built"
import { River } from "./river"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-serif",
  fallback: ["Georgia", "serif"],
})

const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-plain",
  fallback: ["system-ui", "sans-serif"],
})

export const metadata: Metadata = { title: "Tide: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tide coming in. */
export default function Vision() {
  return <River builtOn={BUILT_ON} fonts={`${serif.variable} ${sans.variable}`} />
}
