import { GeistPixelSquare } from "geist/font/pixel"
import type { ReactNode } from "react"

/** Vision 3 brings in Geist Pixel for the timer digits, the section numerals and the bars. */
export default function TickerLayout({ children }: { readonly children: ReactNode }) {
  return <div className={GeistPixelSquare.variable}>{children}</div>
}
