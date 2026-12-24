import type { Metadata } from "next"
import localFont from "next/font/local"

import { Nocturne } from "./nocturne"

const geometric = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  variable: "--font-geometric",
  weight: "100 900",
  preload: false,
})

export const metadata: Metadata = { title: "Tide, Nocturne" }

/** Vision 3 of Tide, at `/vision/3`. */
export default function Vision() {
  return <Nocturne fonts={geometric.variable} />
}
