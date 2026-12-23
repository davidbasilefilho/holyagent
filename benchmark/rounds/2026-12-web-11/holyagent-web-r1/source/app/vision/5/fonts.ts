import localFont from "next/font/local"

export const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-fredoka",
  fallback: ["ui-rounded", "system-ui", "sans-serif"],
})
