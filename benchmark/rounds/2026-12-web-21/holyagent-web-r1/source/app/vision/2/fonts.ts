import localFont from "next/font/local"

/** Literata, a warm text serif drawn for long reading, for the date, the headings and the timer. */
const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-serif",
  fallback: ["Georgia", "serif"],
})

/** Source Sans, a plain humanist sans, for chips, labels and controls. */
const humanist = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
  fallback: ["Segoe UI", "sans-serif"],
})

export const fonts = `${serif.variable} ${humanist.variable}`
