import { GeistSerif } from "geist/font/serif"
import type { ReactNode } from "react"

/**
 * Vision 1 sets in Geist Serif for headlines and large numerals. The root layout already
 * wires Geist Sans and Mono, so this layout only adds the serif's CSS variable.
 */
export default function BroadsheetLayout({ children }: { readonly children: ReactNode }) {
  return <div className={GeistSerif.variable}>{children}</div>
}
