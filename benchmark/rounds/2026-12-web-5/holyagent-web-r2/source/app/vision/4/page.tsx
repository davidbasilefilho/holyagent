import type { Metadata } from "next"
import localFont from "next/font/local"

import { Punch } from "./punch"

/** One file carries both faces: its width runs from condensed for names to extra wide for heads. */
const grotesque = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  variable: "--font-grotesque",
  weight: "100 900",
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
  adjustFontFallback: false,
  fallback: ["Courier New", "monospace"],
})

export const metadata: Metadata = { title: "Punch · Tide" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card, driven from a command line. */
export default function Vision() {
  return <Punch fonts={`${grotesque.variable} ${typewriter.variable}`} />
}
