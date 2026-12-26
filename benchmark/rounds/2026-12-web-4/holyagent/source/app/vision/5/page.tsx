import type { Metadata } from "next"

import { Daybook } from "./daybook"

export const metadata: Metadata = {
  title: "Tide · Daybook",
  description: "Tide as a writer's daybook: the day written down a page, a letter for the week.",
}

/** Vision 5 of Tide, at `/vision/5`. */
export default function Vision() {
  return <Daybook />
}
