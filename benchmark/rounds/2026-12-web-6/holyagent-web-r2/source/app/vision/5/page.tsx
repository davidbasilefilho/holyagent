import type { Metadata } from "next"
import localFont from "next/font/local"

import { PebbleVision } from "./pebbles"

export const metadata: Metadata = { title: "Pebbles and jar, a vision of Tide" }

const soft = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-soft",
})

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles, a stream for the day and a jar to focus. */
export default function Vision() {
  return (
    <div className={soft.variable}>
      <PebbleVision />
    </div>
  )
}
