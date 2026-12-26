import type { Metadata } from "next"
import localFont from "next/font/local"

import "../../tide/stage.css"
import "./river.css"
import { Stage } from "../../tide/stage"
import { River } from "./river"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2",
  weight: "200 800",
  variable: "--serif",
})

const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--sans",
})

export const metadata: Metadata = { title: "Tide: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river, with the tide coming in. */
export default function Vision() {
  return (
    <Stage name={`river ${serif.variable} ${sans.variable}`}>
      <River />
    </Stage>
  )
}
