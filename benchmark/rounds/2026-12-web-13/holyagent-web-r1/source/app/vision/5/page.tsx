import type { Metadata } from "next"
import localFont from "next/font/local"

import "../../tide/stage.css"
import "./pebbles.css"
import { Stage } from "../../tide/stage"
import { Pebbles } from "./pebbles"

const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-standard-normal.woff2",
  weight: "300 700",
  variable: "--fredoka",
  declarations: [{ prop: "font-stretch", value: "75% 125%" }],
})

export const metadata: Metadata = { title: "Tide: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks are pebbles, the day a stream, the timer a jar. */
export default function Vision() {
  return (
    <Stage name={`pebbles ${fredoka.variable}`}>
      <Pebbles />
    </Stage>
  )
}
