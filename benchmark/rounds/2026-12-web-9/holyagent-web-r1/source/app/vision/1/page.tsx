import { GeistMono } from "geist/font/mono"
import { GeistSans } from "geist/font/sans"
import type { Metadata } from "next"

import { BUILT_ON } from "../../tide/built"
import { Grid } from "./grid"

export const metadata: Metadata = { title: "Tide: Grid" }

/** Vision 1 of Tide, at `/vision/1`: the day as a page set in the Swiss manner. */
export default function Vision() {
  return <Grid builtOn={BUILT_ON} fonts={`${GeistSans.variable} ${GeistMono.variable}`} />
}
