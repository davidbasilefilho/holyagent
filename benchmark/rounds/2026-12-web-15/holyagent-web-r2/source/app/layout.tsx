import { GeistMono } from "geist/font/mono"
import { GeistSans } from "geist/font/sans"
import type { Metadata } from "next"
import type { ReactNode } from "react"

import { archivo, courierPrime, fredoka, literata, outfit, sourceSans } from "./fonts"

import "./globals.css"

export const metadata: Metadata = {
  title: { default: "Tide", template: "%s | Tide" },
  description: "A personal day planner: a timeline, a focus timer and a weekly review.",
}

const FONTS = [
  GeistSans,
  GeistMono,
  literata,
  sourceSans,
  outfit,
  archivo,
  courierPrime,
  fredoka,
].map((font) => font.variable)

/** The root of every page: the document, with every face wired in as a CSS variable. */
export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en" className={FONTS.join(" ")}>
      <body>{children}</body>
    </html>
  )
}
