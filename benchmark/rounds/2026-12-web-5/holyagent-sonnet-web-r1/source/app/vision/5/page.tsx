import type { Metadata } from "next"

import "@fontsource-variable/fredoka/wght.css"

import { builtOn } from "../../tide/built-on"
import { Pebbles } from "./pebbles"

export const metadata: Metadata = { title: "Tide: Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: the day as a stream of pebbles. */
export default function Vision() {
  return <Pebbles builtOn={builtOn()} />
}
