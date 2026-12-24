import localFont from "next/font/local"

/** The soft text serif of the date, the headings and the timer. */
const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-serif",
  fallback: ["Georgia", "serif"],
})

/** The plain humanist sans of chips, labels and controls. */
const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
  fallback: ["system-ui", "sans-serif"],
})

/** The class names that make both faces available, for the page and for what opens over it. */
export const fonts = `${serif.variable} ${sans.variable}`
