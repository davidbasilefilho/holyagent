import type { Metadata } from "next"
import localFont from "next/font/local"

import { TypeVariables } from "../../../tide/type-variables"
import { River } from "./river"

import "./theme.css"

const literata = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  adjustFontFallback: "Times New Roman",
})

const sourceSans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
})

export const metadata: Metadata = { title: "Tide, Tide coming in" }

/** Vision 2 of Tide, at `/vision/2`: the day as a river with the tide coming in. */
export default function Vision() {
  return (
    <>
      <TypeVariables
        faces={{ serif: literata.style.fontFamily, sans: sourceSans.style.fontFamily }}
      />
      <River />
    </>
  )
}
