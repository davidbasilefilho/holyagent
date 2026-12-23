import localFont from "next/font/local"

/** The bookish text serif of the date, the headings and the timer. */
export const literata = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-literata",
  fallback: ["Georgia", "serif"],
})

/** The plain humanist sans of the chips, labels and controls. */
export const sourceSans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-source-sans",
  fallback: ["system-ui", "sans-serif"],
})
