import localFont from "next/font/local"

/** One face for both voices: extra wide and heavy for display, condensed for task names. */
const grotesque = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  weight: "100 900",
  variable: "--font-grotesque",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  fallback: ["Arial Black", "sans-serif"],
})

/** The typewriter of times, commands and counts. */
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

/** The class names that make both faces available, for the page and for what opens over it. */
export const fonts = `${grotesque.variable} ${typewriter.variable}`
