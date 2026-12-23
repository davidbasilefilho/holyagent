import localFont from "next/font/local"

/** Fraunces with all its axes, so its softness can be turned up. */
const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2",
  weight: "100 900",
  variable: "--font-serif",
  fallback: ["Georgia", "serif"],
})

const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
  fallback: ["system-ui", "sans-serif"],
})

export const fonts = `${serif.variable} ${sans.variable}`
