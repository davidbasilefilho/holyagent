import localFont from "next/font/local"

const rounded = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-rounded",
  fallback: ["ui-rounded", "system-ui", "sans-serif"],
})

export const fonts = rounded.variable
