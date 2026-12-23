import localFont from "next/font/local"

/** The geometric sans, built on circles, of every word and number of the clock. */
export const round = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-round",
  fallback: ["Century Gothic", "system-ui", "sans-serif"],
})
