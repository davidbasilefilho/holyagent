import localFont from "next/font/local"

const geometric = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-geometric",
  fallback: ["Futura", "Century Gothic", "sans-serif"],
})

export const fonts = geometric.variable
