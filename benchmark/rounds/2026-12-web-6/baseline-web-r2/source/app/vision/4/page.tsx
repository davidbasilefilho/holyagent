import type { Metadata } from "next"
import localFont from "next/font/local"

import { Punch } from "./punch"

const anybody = localFont({
  src: "../../../node_modules/@fontsource-variable/anybody/files/anybody-latin-wdth-normal.woff2",
  weight: "100 900",
  variable: "--font-anybody",
  declarations: [{ prop: "font-stretch", value: "50% 150%" }],
  fallback: ["Arial Black", "sans-serif"],
})
const sofia = localFont({
  src: "../../../node_modules/@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2",
  weight: "1 1000",
  variable: "--font-sofia",
})
const courier = localFont({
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
  variable: "--font-courier",
  fallback: ["Courier New", "monospace"],
})

export const metadata: Metadata = { title: "Tide 4, Punch" }

/** Vision 4 of Tide, at `/vision/4`. */
export default function Vision() {
  return <Punch fonts={`${anybody.variable} ${sofia.variable} ${courier.variable}`} />
}
