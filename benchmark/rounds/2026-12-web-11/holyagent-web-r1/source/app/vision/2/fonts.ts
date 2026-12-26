import localFont from "next/font/local"

export const literata = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-standard-normal.woff2",
  weight: "200 900",
  variable: "--font-literata",
  fallback: ["Georgia", "serif"],
  adjustFontFallback: "Times New Roman",
})

export const sourceSans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-source-sans",
  fallback: ["system-ui", "sans-serif"],
})
