import localFont from "next/font/local"

/** Archivo with its width axis: extra wide and black for headings, condensed for task names. */
const grotesque = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  variable: "--font-grotesque",
  fallback: ["Arial Black", "Arial", "sans-serif"],
})

const typewriter = localFont({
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
  fallback: ["Courier New", "monospace"],
})

export const fonts = `${grotesque.variable} ${typewriter.variable}`
