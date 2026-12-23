import type { Metadata } from "next"

import { TideProvider } from "../../tide/parts"
import { Grid } from "./grid"

export const metadata: Metadata = { title: "Grid – Tide" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set in the Swiss manner. */
export default function Vision() {
  return (
    <TideProvider>
      <Grid />
    </TideProvider>
  )
}
