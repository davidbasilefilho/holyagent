import type { Metadata } from "next"
import localFont from "next/font/local"

import { BUILT_ON } from "../../tide/built"
import { Punch } from "./punch"

export const metadata: Metadata = {
  title: "Punch, Tide vision 4",
  description: "The day as a punch card of quarter-hour slots, driven by hand or by command.",
}

/** One family for the extra-wide headings and the condensed task names, through its width axis. */
const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  variable: "--grotesque",
  fallback: ["Arial Black", "Arial", "sans-serif"],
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
  variable: "--typewriter",
  fallback: ["Courier New", "monospace"],
})

/** Vision 4 of Tide, at `/vision/4`: Punch. */
export default function Vision() {
  return <Punch builtOn={BUILT_ON} fonts={`${archivo.variable} ${courier.variable}`} />
}
