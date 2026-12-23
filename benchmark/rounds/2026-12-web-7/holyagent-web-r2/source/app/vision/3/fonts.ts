import localFont from "next/font/local"

/** A geometric sans drawn from circles, for everything in this vision. */
export const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-outfit",
  fallback: ["Century Gothic", "system-ui", "sans-serif"],
})
