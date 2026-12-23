import localFont from "next/font/local"

/** A rounded, slightly quirky grotesque with round numerals. */
const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-pebble",
})

export const fonts = fredoka.variable
