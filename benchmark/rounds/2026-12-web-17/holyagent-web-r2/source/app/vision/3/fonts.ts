import localFont from "next/font/local"

const circular = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-circular",
  fallback: ["system-ui", "sans-serif"],
})

/** The class name that makes the round sans available, for the page and for what opens over it. */
export const fonts = circular.variable
