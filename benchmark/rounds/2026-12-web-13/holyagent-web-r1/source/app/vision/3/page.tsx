import type { Metadata } from "next"
import localFont from "next/font/local"

import "../../tide/stage.css"
import "./nocturne.css"
import { Stage } from "../../tide/stage"
import { Nocturne } from "./nocturne"

const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--outfit",
})

export const metadata: Metadata = { title: "Tide: Nocturne" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face seen at night. */
export default function Vision() {
  return (
    <Stage name={`nocturne ${outfit.variable}`}>
      <Nocturne />
    </Stage>
  )
}
