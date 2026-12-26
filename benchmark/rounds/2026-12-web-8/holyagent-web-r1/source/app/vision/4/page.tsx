import type { Metadata } from "next"
import localFont from "next/font/local"

import { TypeVariables } from "../../../tide/type-variables"
import { Punch } from "./punch"

import "./theme.css"

/** One variable face for both extremes: extra-wide for headings, condensed for task names. */
const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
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
})

export const metadata: Metadata = { title: "Tide, Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card. */
export default function Vision() {
  return (
    <>
      <TypeVariables
        faces={{ grotesque: archivo.style.fontFamily, type: courier.style.fontFamily }}
      />
      <Punch />
    </>
  )
}
