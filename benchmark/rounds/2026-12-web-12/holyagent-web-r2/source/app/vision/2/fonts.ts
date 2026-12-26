import localFont from "next/font/local"

/** A soft text serif for the date, the headings and the timer. */
const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2",
  weight: "100 900",
  variable: "--font-serif",
  adjustFontFallback: "Times New Roman",
})

/** A plain humanist sans for chips, labels and controls. */
const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
})

export const fonts = `${serif.variable} ${sans.variable}`
