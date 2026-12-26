import type { Metadata } from "next"

import { DialApp } from "./dial-app"

export const metadata: Metadata = {
  title: "Tide · Dial",
  description:
    "Tide as one 24-hour dial: tasks are arcs on the rim and the focus timer is the hand.",
}

/** Vision 3 of Tide, at `/vision/3`: the day as a single clock face. */
export default function Vision() {
  return <DialApp />
}
