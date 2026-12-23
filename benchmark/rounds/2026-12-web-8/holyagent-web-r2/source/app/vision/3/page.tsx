import type { Metadata } from "next"
import localFont from "next/font/local"

import { BUILT_ON } from "../../tide/built"
import { Nocturne } from "./nocturne"

export const metadata: Metadata = {
  title: "Nocturne, Tide vision 3",
  description: "The day as a clock face at night: every task is an arc on the ring of hours.",
}

const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--round",
  fallback: ["Century Gothic", "system-ui", "sans-serif"],
})

/** Vision 3 of Tide, at `/vision/3`: Nocturne. */
export default function Vision() {
  return <Nocturne builtOn={BUILT_ON} fonts={outfit.variable} />
}
