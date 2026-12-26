import localFont from "next/font/local"

/** A sans built on circles, from the lightest readout to the medium of the titles. */
export const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-outfit",
})
