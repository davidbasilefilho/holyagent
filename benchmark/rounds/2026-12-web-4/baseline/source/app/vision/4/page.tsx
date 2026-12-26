import type { Metadata } from "next"

import { Mosaic } from "./Mosaic"

export const metadata: Metadata = {
  title: "Tide · Mosaic",
  description: "Your day as squared paper: tasks laid in as blocks of quarter-hour tiles.",
}

/** Vision 4 of Tide, at `/vision/4`. */
export default function Vision() {
  return <Mosaic />
}
