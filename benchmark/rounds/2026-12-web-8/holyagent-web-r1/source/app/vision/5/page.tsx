import type { Metadata } from "next"
import localFont from "next/font/local"

import { TypeVariables } from "../../../tide/type-variables"
import { Pebbles } from "./pebbles"

import "./theme.css"

const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
})

export const metadata: Metadata = { title: "Tide, Pebbles and jar" }

/** Vision 5 of Tide, at `/vision/5`: tasks as pebbles in a stream, and focus as a jar of water. */
export default function Vision() {
  return (
    <>
      <TypeVariables faces={{ round: fredoka.style.fontFamily }} />
      <Pebbles />
    </>
  )
}
