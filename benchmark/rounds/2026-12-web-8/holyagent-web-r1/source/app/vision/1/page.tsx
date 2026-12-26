import type { Metadata } from "next"

import { Grid } from "./grid"

import "./theme.css"

export const metadata: Metadata = { title: "Tide, Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set in the Swiss manner. */
export default function Vision() {
  return <Grid />
}
