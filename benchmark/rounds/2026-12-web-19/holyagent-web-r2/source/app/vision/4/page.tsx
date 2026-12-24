import type { Metadata } from "next"
import localFont from "next/font/local"

import { Punch } from "./punch"

/** One face with a width axis: extra wide for the headings, condensed for the names of tasks. */
const grotesque = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  variable: "--font-grotesque",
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

export const metadata: Metadata = { title: "Tide – Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a card of slots that tasks are punched out of. */
export default function Vision() {
  return <Punch fonts={`${grotesque.variable} ${typewriter.variable}`} />
}
