import localFont from "next/font/local"

/** A geometric sans built on circles. */
const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-circle",
})

export const fonts = outfit.variable
