import type { Metadata } from "next"
import localFont from "next/font/local"

import { NocturneVision } from "./nocturne"

const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  variable: "--font-outfit",
  weight: "100 900",
  fallback: ["system-ui", "sans-serif"],
})

export const metadata: Metadata = {
  title: "Tide, Nocturne",
  description: "The day as a clock face at night: tasks are arcs on a ring and focus is its hand.",
}

/** Vision 3 of Tide, at `/vision/3`: Nocturne. */
export default function Vision() {
  return <NocturneVision fonts={outfit.variable} />
}
