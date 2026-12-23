import localFont from "next/font/local"

export const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-outfit",
  fallback: ["system-ui", "sans-serif"],
})
