import type { Metadata } from "next"
import localFont from "next/font/local"

import { PunchVision } from "./punch"

const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  fallback: ["Impact", "sans-serif"],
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

export const metadata: Metadata = {
  title: "Tide, Punch",
  description: "The day as a punch card of quarter-hour slots, driven by pointing or by typing.",
}

/** Vision 4 of Tide, at `/vision/4`: Punch. */
export default function Vision() {
  return <PunchVision fonts={`${archivo.variable} ${courier.variable}`} />
}
