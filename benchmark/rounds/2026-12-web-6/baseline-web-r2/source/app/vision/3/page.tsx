import type { Metadata } from "next"
import localFont from "next/font/local"

import { Nocturne } from "./nocturne"

const sora = localFont({
  src: "../../../node_modules/@fontsource-variable/sora/files/sora-latin-wght-normal.woff2",
  weight: "100 800",
  variable: "--font-sora",
})

export const metadata: Metadata = { title: "Tide 3, Nocturne" }

/** Vision 3 of Tide, at `/vision/3`. */
export default function Vision() {
  return <Nocturne fonts={sora.variable} />
}
