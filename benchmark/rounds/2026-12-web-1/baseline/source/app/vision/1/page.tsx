import { GeistSerif } from "geist/font/serif"
import type { Metadata } from "next"

import { Almanac } from "./Almanac"

export const metadata: Metadata = {
  title: "Tide · Almanac",
  description: "Tide set as an editorial broadsheet: the day as a ledger, a focus feature and a typeset weekly report.",
}

/** Vision 1 of Tide, at `/vision/1`: the Almanac. */
export default function Vision() {
  return <Almanac fontClass={GeistSerif.variable} />
}
