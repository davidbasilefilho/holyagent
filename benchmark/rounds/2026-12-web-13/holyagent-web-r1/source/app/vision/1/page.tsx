import type { Metadata } from "next"

import "../../tide/stage.css"
import "./grid.css"
import { Stage } from "../../tide/stage"
import { Grid } from "./grid"

export const metadata: Metadata = { title: "Tide: Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set in the Swiss manner. */
export default function Vision() {
  return (
    <Stage name="grid">
      <Grid />
    </Stage>
  )
}
