import type { Metadata } from "next"
import localFont from "next/font/local"

import "../../tide/stage.css"
import "./punch.css"
import { Stage } from "../../tide/stage"
import { Punch } from "./punch"

const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  weight: "100 900",
  variable: "--archivo",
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
  variable: "--courier",
})

export const metadata: Metadata = { title: "Tide: Punch" }

/** Vision 4 of Tide, at `/vision/4`: the day as a punch card. */
export default function Vision() {
  return (
    <Stage name={`punch ${archivo.variable} ${courier.variable}`}>
      <Punch />
    </Stage>
  )
}
