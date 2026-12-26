import type { Metadata } from "next"
import localFont from "next/font/local"

import { BUILT_ON } from "../../tide/built"
import { Punch } from "./punch"

const wide = localFont({
  src: "../../../node_modules/@fontsource-variable/anybody/files/anybody-latin-standard-normal.woff2",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "50% 150%" }],
  variable: "--font-wide",
  fallback: ["Arial Black", "sans-serif"],
})

const tight = localFont({
  src: "../../../node_modules/@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2",
  weight: "1 1000",
  variable: "--font-tight",
  fallback: ["Arial Narrow", "sans-serif"],
})

const typed = localFont({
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
  variable: "--font-typed",
  fallback: ["Courier New", "monospace"],
})

export const metadata: Metadata = { title: "Tide: Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card of quarter-hour slots. */
export default function Vision() {
  return <Punch builtOn={BUILT_ON} fonts={`${wide.variable} ${tight.variable} ${typed.variable}`} />
}
