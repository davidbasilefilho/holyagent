import type { Metadata } from "next"

import { Daybook } from "./daybook"
import { newsreader } from "./fonts"

export const metadata: Metadata = {
  title: "Tide · Daybook",
  description:
    "The day as a page in a writer’s daybook: lines written at their times, a red-pen timer and a letter on the week.",
}

/** Vision 5 of Tide, at `/vision/5`. */
export default function Vision() {
  return <Daybook fontClass={newsreader.variable} />
}
