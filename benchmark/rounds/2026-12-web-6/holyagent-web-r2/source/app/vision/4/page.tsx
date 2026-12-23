import type { Metadata } from "next"
import localFont from "next/font/local"

import { PunchVision } from "./punch"

export const metadata: Metadata = { title: "Punch, a vision of Tide" }

/** One family from its narrowest cut to its widest: the task names and the headlines. */
const press = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  variable: "--font-press",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
})

const typewriter = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2",
      weight: "700",
    },
  ],
  variable: "--font-typewriter",
})

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card. */
export default function Vision() {
  return (
    <div className={`${press.variable} ${typewriter.variable}`}>
      <PunchVision />
    </div>
  )
}
