import localFont from "next/font/local"

/** One industrial face with a width axis: extra-wide and heavy for display, condensed for tasks. */
export const archivo = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  variable: "--font-archivo",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  fallback: ["Impact", "Arial Black", "sans-serif"],
})

/** A typewriter for times, commands and counts. */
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
