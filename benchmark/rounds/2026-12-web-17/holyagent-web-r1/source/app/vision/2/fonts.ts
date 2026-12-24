import localFont from "next/font/local"

/** Literata, a soft book serif, for the date, the headings and the timer. */
const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-standard-normal.woff2",
  variable: "--serif",
  weight: "200 900",
  adjustFontFallback: "Times New Roman",
})

/** Source Sans 3, a plain humanist sans, for everything that is read or pressed. */
const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  variable: "--sans",
  weight: "200 900",
})

export const fonts = `${serif.variable} ${sans.variable}`
