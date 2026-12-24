import localFont from "next/font/local"

/** The soft text serif of the date, the headings and the timer. */
export const literata = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-standard-normal.woff2",
  weight: "200 900",
  variable: "--font-literata",
})

/** The plain humanist sans of chips, labels and controls. */
export const cabin = localFont({
  src: "../../../node_modules/@fontsource-variable/cabin/files/cabin-latin-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-cabin",
})
