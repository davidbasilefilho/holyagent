import localFont from "next/font/local"

/** The very heavy, extra-wide face of the date, the headings and the timer. */
export const wide = localFont({
  src: "../../../node_modules/@fontsource-variable/anybody/files/anybody-latin-standard-normal.woff2",
  weight: "100 900",
  variable: "--font-wide",
  declarations: [{ prop: "font-stretch", value: "50% 150%" }],
  fallback: ["Arial Black", "sans-serif"],
})

/** The tight condensed grotesque of task names. */
export const tight = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  weight: "100 900",
  variable: "--font-tight",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  fallback: ["Arial Narrow", "sans-serif"],
})

/** The typewriter of times, commands and counts. */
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
  fallback: ["Courier New", "monospace"],
})
