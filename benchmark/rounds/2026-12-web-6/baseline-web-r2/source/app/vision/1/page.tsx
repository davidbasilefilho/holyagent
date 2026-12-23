import type { Metadata } from "next"

import { Grid } from "./grid"

export const metadata: Metadata = { title: "Tide 1, Grid" }

/** Vision 1 of Tide, at `/vision/1`. */
export default function Vision() {
  return <Grid />
}
