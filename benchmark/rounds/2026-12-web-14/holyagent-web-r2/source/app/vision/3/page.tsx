import type { Metadata } from "next"
import localFont from "next/font/local"

import { Nocturne } from "./nocturne"

export const metadata: Metadata = {
  title: "Nocturne, vision 3 of Tide",
  description: "The day as a clock face seen at night.",
}

const geometric = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-geometric",
})

/** Vision 3 of Tide, at `/vision/3`. */
export default function Vision() {
  return <Nocturne font={geometric.variable} />
}
