import localFont from "next/font/local"

const rounded = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-rounded",
  fallback: ["ui-rounded", "system-ui", "sans-serif"],
})

/** The class name that makes the round face available, for the page and for what opens over it. */
export const fonts = rounded.variable
