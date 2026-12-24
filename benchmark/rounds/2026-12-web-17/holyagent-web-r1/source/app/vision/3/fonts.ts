import localFont from "next/font/local"

/** Outfit, a geometric sans drawn from circles, for the whole vision. */
const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  variable: "--outfit",
  weight: "100 900",
})

export const fonts = outfit.variable
