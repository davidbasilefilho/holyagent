import localFont from "next/font/local"

/** Fredoka, a rounded and slightly quirky grotesque: heavy for headings and numerals, regular to read. */
const round = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-round",
  fallback: ["ui-rounded", "system-ui", "sans-serif"],
})

export const fonts = round.variable
