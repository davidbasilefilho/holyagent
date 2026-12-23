import type { Metadata } from "next"

import { buildDay } from "../../tide/data"
import { Grid } from "./vision"

export const metadata: Metadata = { title: "Tide, Grid" }

/** Vision 1 of Tide, at `/vision/1`. */
export default function Vision() {
  return <Grid built={buildDay()} />
}
