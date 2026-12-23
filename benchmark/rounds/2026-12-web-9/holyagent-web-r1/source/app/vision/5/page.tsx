import type { Metadata } from "next"
import localFont from "next/font/local"

import { BUILT_ON } from "../../tide/built"
import { Pebbles } from "./pebbles"

const soft = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-soft",
  fallback: ["Arial Rounded MT Bold", "system-ui", "sans-serif"],
})

export const metadata: Metadata = { title: "Tide: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles in a stream, and a jar for the timer. */
export default function Vision() {
  return <Pebbles builtOn={BUILT_ON} fonts={soft.variable} />
}
