import type { Metadata } from "next"

import { Pebble } from "./pebble"

export const metadata: Metadata = {
  title: "Pebble · Tide",
  description:
    "Tide as a pocket of pebbles and stickers: drag tasks onto the day's rail, focus on a draining blob, and review the week on a sticker chart.",
}

/** Vision 4 of Tide, at `/vision/4`: Pebble, a tactile, playful, app-like day planner. */
export default function Vision() {
  return <Pebble />
}
