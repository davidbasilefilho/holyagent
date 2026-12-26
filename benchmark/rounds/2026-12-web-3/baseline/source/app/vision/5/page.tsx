import type { Metadata } from "next"

import { SignalBox } from "./signal-box"

export const metadata: Metadata = {
  title: "Tide: Signal box",
}

/** Vision 5 of Tide, at `/vision/5`: the day as a railway signal box. */
export default function Vision() {
  return <SignalBox />
}
