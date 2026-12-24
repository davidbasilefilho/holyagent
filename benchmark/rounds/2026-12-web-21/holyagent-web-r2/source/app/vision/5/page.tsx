import type { Metadata } from "next"
import localFont from "next/font/local"

import { Pebbles } from "./pebbles"

const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-fredoka",
})

export const metadata: Metadata = { title: "Tide: Pebbles and Jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles, the day as a stream, focus as a jar. */
export default function Vision() {
  return (
    <div className={fredoka.variable}>
      <Pebbles />
    </div>
  )
}
