import localFont from "next/font/local"

/** One family from extra condensed to extra wide: the task names and the headings. */
export const industrial = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  variable: "--font-industrial",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
})

export const typewriter = localFont({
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
  variable: "--font-typewriter",
})
