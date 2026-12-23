import localFont from "next/font/local"

/** The bookish serif of the date, the headings and the timer. */
export const literata = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--serif",
  fallback: ["Georgia", "serif"],
})

/** The humanist sans of chips, labels and controls. */
export const sourceSans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--sans",
  fallback: ["system-ui", "sans-serif"],
})
