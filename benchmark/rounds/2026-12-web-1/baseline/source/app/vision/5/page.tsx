import { GeistPixelCircle, GeistPixelGrid, GeistPixelLine, GeistPixelSquare } from "geist/font/pixel"
import type { Metadata } from "next"

import { Pocket } from "./pocket"

export const metadata: Metadata = {
  title: "Tide · Pocket",
  description: "Tide as a dot-matrix handheld: a day strip, a focus timer and last week's high scores.",
}

/** Vision 5 of Tide, at `/vision/5`: Pocket, a dot-matrix handheld for your day. */
export default function Vision() {
  const fonts = [GeistPixelSquare, GeistPixelGrid, GeistPixelLine, GeistPixelCircle]
    .map((font) => font.variable)
    .join(" ")
  return <Pocket fontClassName={fonts} />
}
