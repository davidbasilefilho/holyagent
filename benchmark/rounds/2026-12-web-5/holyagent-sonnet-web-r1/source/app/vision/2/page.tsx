import type { Metadata } from "next"

import "@fontsource-variable/literata/opsz.css"
import "@fontsource-variable/source-sans-3/wght.css"

import { builtOn } from "../../tide/built-on"
import { River } from "./river"

export const metadata: Metadata = { title: "Tide: Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tasks afloat on it. */
export default function Vision() {
  return <River builtOn={builtOn()} />
}
