import localFont from "next/font/local"

/** The soft text serif of the date, the headings and the timer. */
export const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-book",
  fallback: ["Georgia", "serif"],
  adjustFontFallback: "Times New Roman",
})

/** The plain humanist sans of chips, labels and controls. */
export const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-plain",
  fallback: ["system-ui", "sans-serif"],
})
