import type { Metadata } from "next"
import localFont from "next/font/local"

import { TypeVariables } from "../../../tide/type-variables"
import { Nocturne } from "./nocturne"

import "./theme.css"

const urbanist = localFont({
  src: "../../../node_modules/@fontsource-variable/urbanist/files/urbanist-latin-wght-normal.woff2",
  weight: "100 900",
})

export const metadata: Metadata = { title: "Tide, Nocturne" }

/** Vision 3 of Tide, at `/vision/3`: the day as a clock face seen at night. */
export default function Vision() {
  return (
    <>
      <TypeVariables faces={{ round: urbanist.style.fontFamily }} />
      <Nocturne />
    </>
  )
}
