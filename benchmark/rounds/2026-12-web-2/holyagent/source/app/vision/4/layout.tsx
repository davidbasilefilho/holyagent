import { GeistPixelCircle } from "geist/font/pixel"
import type { ReactNode } from "react"

/**
 * Loads Geist Pixel Circle for Pebble's numerals and timer. The font arrives as the CSS
 * variable `--font-geist-pixel-circle`, which the vision's styles read.
 */
export default function PebbleLayout({ children }: { readonly children: ReactNode }) {
  return <div className={GeistPixelCircle.variable}>{children}</div>
}
