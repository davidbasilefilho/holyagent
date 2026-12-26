import type { Metadata } from "next"
import localFont from "next/font/local"

import { BUILT_ON } from "../../tide/built"
import { Pebbles } from "./pebbles"

export const metadata: Metadata = {
  title: "Pebbles and Jar, Tide vision 5",
  description: "Every task is a pebble, the day is a stream and the focus timer is a glass jar.",
}

const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--bouncy",
  fallback: ["Trebuchet MS", "system-ui", "sans-serif"],
})

/** Vision 5 of Tide, at `/vision/5`: Pebbles and Jar. */
export default function Vision() {
  return <Pebbles builtOn={BUILT_ON} fonts={fredoka.variable} />
}
