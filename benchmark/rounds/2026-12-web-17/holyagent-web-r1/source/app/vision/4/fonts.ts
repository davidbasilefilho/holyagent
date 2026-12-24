import localFont from "next/font/local"

/** Anybody at its widest and heaviest, for the date, the headings and the timer. */
const wide = localFont({
  src: "../../../node_modules/@fontsource-variable/anybody/files/anybody-latin-standard-normal.woff2",
  variable: "--wide",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "50% 150%" }],
})

/** Archivo at its narrowest, a tight condensed grotesque, for task names and controls. */
const tight = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  variable: "--tight",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
})

/** Courier Prime, a typewriter face, for times, commands and counts. */
const type = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2",
      weight: "700",
    },
  ],
  variable: "--type",
})

export const fonts = `${wide.variable} ${tight.variable} ${type.variable}`
