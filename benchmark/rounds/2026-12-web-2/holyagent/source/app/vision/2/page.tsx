import type { Metadata } from "next"

import { Moonpool } from "./moonpool"

export const metadata: Metadata = {
  title: "Moonpool: Tide vision 2",
  description:
    "Tide as a night dial: the day wraps around a tide clock, tasks are arcs on its ring, and the week is seven small dials.",
}

/** Vision 2 of Tide, at `/vision/2`. */
export default function Vision() {
  return <Moonpool />
}
