import type { Metadata } from "next"

import "@fontsource-variable/outfit/wght.css"

import { builtOn } from "../../tide/built-on"
import { Nocturne } from "./nocturne"

export const metadata: Metadata = { title: "Tide: Nocturne" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face at night. */
export default function Vision() {
  return <Nocturne builtOn={builtOn()} />
}
