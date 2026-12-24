import localFont from "next/font/local"

/** Fredoka, a rounded and slightly odd grotesque, heavy for headings and regular for reading. */
const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  variable: "--fredoka",
  weight: "300 700",
})

export const fonts = fredoka.variable
