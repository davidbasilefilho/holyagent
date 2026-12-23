import type { Metadata } from "next"
import localFont from "next/font/local"

import { BUILT_ON } from "../../tide/built"
import { Nocturne } from "./nocturne"

const round = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-round",
  fallback: ["Century Gothic", "system-ui", "sans-serif"],
})

export const metadata: Metadata = { title: "Tide: Nocturne" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face seen at night. */
export default function Vision() {
  return <Nocturne builtOn={BUILT_ON} fonts={round.variable} />
}
