import localFont from "next/font/local"

/** Outfit, a geometric sans built on circles, for everything on the clock face. */
const geometric = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-geometric",
  fallback: ["Century Gothic", "sans-serif"],
})

export const fonts = geometric.variable
