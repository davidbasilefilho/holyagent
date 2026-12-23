import type { Metadata } from "next"
import type { ReactNode } from "react"

import "./globals.css"

export const metadata: Metadata = {
  title: "Tide",
  description: "A personal day planner: a timeline, a focus timer and a weekly review.",
}

/** The root of every page. Each page wires in its own typefaces, so none loads another's. */
export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
