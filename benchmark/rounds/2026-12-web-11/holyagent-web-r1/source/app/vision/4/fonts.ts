import localFont from "next/font/local"

/** One variable face for both extremes: its width goes from condensed to extra wide. */
export const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  weight: "100 900",
  variable: "--font-archivo",
  fallback: ["Arial Black", "Arial", "sans-serif"],
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
})

export const courier = localFont({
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
  variable: "--font-courier",
  fallback: ["Courier New", "monospace"],
})
