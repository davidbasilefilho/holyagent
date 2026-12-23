import type { Metadata } from "next"
import localFont from "next/font/local"

import { BUILT_ON } from "../../tide/built-on"
import { Pebbles } from "./pebbles"

const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-bouncy",
})

export const metadata: Metadata = { title: "Tide, Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks are pebbles, the day a stream, the timer a jar. */
export default function Vision() {
  return (
    <div className={fredoka.variable}>
      <Pebbles builtOn={BUILT_ON} />
    </div>
  )
}
