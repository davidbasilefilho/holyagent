import localFont from "next/font/local"

/** One grotesque with a width axis: extra wide and heavy for the date, condensed for task names. */
const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  variable: "--font-press",
})

/** The typewriter, for times, commands and counts. */
const courier = localFont({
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
  variable: "--font-type",
  adjustFontFallback: false,
  fallback: ["Courier New", "monospace"],
})

export const fonts = `${archivo.variable} ${courier.variable}`
