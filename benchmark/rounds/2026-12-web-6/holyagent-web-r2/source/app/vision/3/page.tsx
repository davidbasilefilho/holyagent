import type { Metadata } from "next"
import localFont from "next/font/local"

import { NocturneVision } from "./nocturne"

export const metadata: Metadata = { title: "Nocturne, a vision of Tide" }

const round = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-round",
})

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face at night. */
export default function Vision() {
  return (
    <div className={round.variable}>
      <NocturneVision />
    </div>
  )
}
