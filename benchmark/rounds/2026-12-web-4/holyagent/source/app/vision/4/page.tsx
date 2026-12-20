import type { Metadata } from "next"

import { Mosaic } from "./Mosaic"

export const metadata: Metadata = {
  title: "Tide · Mosaic",
  description: "Tide as a sheet of quarter-hour tiles: plan, focus and review your day in blocks.",
}

/** Vision 4 of Tide, at `/vision/4`. */
export default function Vision() {
  return <Mosaic />
}
