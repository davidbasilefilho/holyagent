import type { Metadata } from "next"

import { Vision } from "./vision"

export const metadata: Metadata = {
  title: "Tide, Grid",
  description:
    "The day as a page in the Swiss manner: three columns, hairlines and one signal blue.",
}

/** Vision 1 of Tide, at `/vision/1`. */
export default function Page() {
  return <Vision />
}
