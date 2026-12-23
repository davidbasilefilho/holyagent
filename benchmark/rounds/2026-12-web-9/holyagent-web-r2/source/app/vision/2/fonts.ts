import localFont from "next/font/local"

export const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2",
  variable: "--font-serif",
  weight: "200 800",
  adjustFontFallback: "Times New Roman",
})

export const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  variable: "--font-humanist",
  weight: "200 900",
})
