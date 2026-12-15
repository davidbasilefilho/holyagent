import type { Metadata, Viewport } from "next"

import { Broadsheet } from "./broadsheet"

export const metadata: Metadata = {
  title: "Tide · Broadsheet",
  description:
    "Tide set as a daily newspaper: today's plan as a ruled ledger, a focus timer in the masthead and a weekly review written like a front page.",
}

export const viewport: Viewport = {
  themeColor: "#f4efe6",
  colorScheme: "light",
}

/** Vision 1 of Tide, at `/vision/1`: the Broadsheet. */
export default function Vision() {
  return <Broadsheet />
}
